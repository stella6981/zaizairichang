// Local launcher for the Windows distribution. Uses only the Go standard library.
package main

import (
	"crypto/sha256"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const identityPath = "/__virtual_pet_local"

func main() {
	rootFlag := flag.String("root", "", "website directory")
	noBrowser := flag.Bool("no-browser", false, "do not open a browser")
	flag.Parse()

	root := *rootFlag
	if root == "" {
		executable, err := os.Executable()
		if err != nil {
			log.Fatal(err)
		}
		root = filepath.Join(filepath.Dir(executable), "..")
	}
	root, err := filepath.Abs(root)
	if err != nil {
		log.Fatal(err)
	}
	if info, err := os.Stat(filepath.Join(root, "index.html")); err != nil || info.IsDir() {
		log.Fatal("index.html was not found. Extract the entire ZIP before starting.")
	}

	// Use a stable port so stored artwork and site permissions survive restarts.
	// If another app owns it, try a short list of alternate loopback ports.
	identity := fmt.Sprintf("%x", sha256.Sum256([]byte(root)))
	listener, address, err := bindOrReuse(identity)
	if err != nil {
		log.Fatal(err)
	}
	url := "http://" + address + "/"
	fmt.Printf("Virtual Pet: %s\n", url)
	if listener == nil {
		if !*noBrowser {
			openBrowser(url)
		}
		return
	}

	for extension, contentType := range map[string]string{
		".js": "text/javascript", ".mjs": "text/javascript",
		".wasm": "application/wasm", ".task": "application/octet-stream",
	} {
		if err := mime.AddExtensionType(extension, contentType); err != nil {
			log.Fatal(err)
		}
	}

	files := http.FileServer(http.Dir(root))
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != address {
			http.Error(w, "Use the localhost address printed by the launcher.", http.StatusForbidden)
			return
		}
		w.Header().Set("Permissions-Policy", "camera=(self), microphone=()")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.URL.Path == identityPath {
			w.Header().Set("Cache-Control", "no-store")
			fmt.Fprint(w, identity)
			return
		}
		switch r.URL.Path {
		case "/", "/index.html", "/app.js", "/style.css", "/hand-camera.js":
			files.ServeHTTP(w, r)
		default:
			if path.Clean(r.URL.Path) == r.URL.Path && !strings.HasSuffix(r.URL.Path, "/") &&
				(strings.HasPrefix(r.URL.Path, "/assets/") || strings.HasPrefix(r.URL.Path, "/vendor/mediapipe/")) {
				files.ServeHTTP(w, r)
				return
			}
			http.NotFound(w, r)
		}
	})

	server := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second}
	fmt.Println("Keep this window open while playing. Press Ctrl+C to stop.")
	if !*noBrowser {
		openBrowser(url)
	}
	log.Fatal(server.Serve(listener))
}

func bindOrReuse(identity string) (net.Listener, string, error) {
	client := &http.Client{
		Timeout:       500 * time.Millisecond,
		Transport:     &http.Transport{DisableKeepAlives: true},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	for port := 3000; port <= 3010; port++ {
		address := fmt.Sprintf("localhost:%d", port)
		listener, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", port))
		if err == nil {
			return listener, address, nil
		}
		response, err := client.Get("http://" + address + identityPath)
		if err != nil {
			continue
		}
		body, readErr := io.ReadAll(io.LimitReader(response.Body, 128))
		response.Body.Close()
		if response.StatusCode == http.StatusOK && readErr == nil && string(body) == identity {
			return nil, address, nil
		}
	}
	return nil, "", fmt.Errorf("no local port is available between 3000 and 3010")
}

func openBrowser(url string) {
	if runtime.GOOS != "windows" {
		return
	}
	if err := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url).Start(); err != nil {
		log.Printf("Open this address in your browser: %s", url)
	}
}
