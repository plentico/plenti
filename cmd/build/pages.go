package build

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/plentico/pico/pkg/pico"
	"github.com/plentico/plenti/readers"
)

// envProps are sitewide values passed to every layout.
type envProps struct {
	Local       bool              `json:"local"`
	BaseURL     string            `json:"baseurl"`
	Media       string            `json:"media"`
	Fingerprint string            `json:"fingerprint"`
	SiteVars    map[string]any    `json:"sitevars"`
	Routes      map[string]string `json:"routes"`
	CMS         cmsEnv            `json:"cms"`
}

type cmsEnv struct {
	Provider         string `json:"provider"`
	Repo             string `json:"repo"`
	RedirectUrl      string `json:"redirect_url"`
	AppId            string `json:"app_id"`
	Branch           string `json:"branch"`
	AuthorizationUrl string `json:"authorization_url"`
	AccessTokenUrl   string `json:"access_token_url"`
	ApiBaseUrl       string `json:"api_base_url"`
}

func getEnvProps(siteConfig readers.SiteConfig) envProps {
	return envProps{
		Local:       Local,
		BaseURL:     siteConfig.BaseURL,
		Media:       siteConfig.Media,
		Fingerprint: siteConfig.Fingerprint,
		SiteVars:    siteConfig.SiteVars,
		Routes:      siteConfig.Routes,
		CMS: cmsEnv{
			Provider:         siteConfig.CMS.Provider,
			Repo:             siteConfig.CMS.Repo,
			RedirectUrl:      siteConfig.CMS.RedirectUrl,
			AppId:            siteConfig.CMS.AppId,
			Branch:           siteConfig.CMS.Branch,
			AuthorizationUrl: siteConfig.CMS.AuthorizationUrl,
			AccessTokenUrl:   siteConfig.CMS.AccessTokenUrl,
			ApiBaseUrl:       siteConfig.CMS.ApiBaseUrl,
		},
	}
}

// getLayoutsDir returns the layouts directory for the current build
// (the materialized theme dir when a theme is used, otherwise the project).
func getLayoutsDir() string {
	if themeTmpDir != "" {
		return filepath.Join(themeTmpDir, "layouts")
	}
	return "layouts"
}

// Pages renders static HTML pages for every content node using Pico.
func Pages(buildPath string, siteConfig readers.SiteConfig, allContent []ContentNode) error {

	defer Benchmark(time.Now(), "Rendering pages with Pico")

	Log("\nRendering static pages:")

	layoutsDir := getLayoutsDir()
	entrypoint := siteConfig.BaseLayout
	rootLayout := filepath.Join(layoutsDir, entrypoint)
	if _, err := os.Stat(rootLayout); err != nil {
		return fmt.Errorf("can't find base layout %s: %w", rootLayout, err)
	}

	env := getEnvProps(siteConfig)
	envMap := structToMap(env)
	allContentProps := contentToMaps(allContent)
	allContentSource := "/core/allContent.json"
	if siteConfig.Fingerprint != "" {
		allContentSource += "?v=" + siteConfig.Fingerprint
	}
	externalAllContent := pico.NewExternalProp(allContentProps, allContentSource)
	// The shared content payload is always written, even when no page
	// declares allContent: the CMS uses it for the editor, and pages that
	// do declare the prop then fetch the same URL instead of downloading
	// the full content list twice.
	if err := writeAllContent(buildPath, allContent); err != nil {
		return err
	}

	pageCounter := 0
	for _, node := range allContent {
		contentLayout := filepath.Join(layoutsDir, "content", node.Type+".pico")
		if _, err := os.Stat(contentLayout); err != nil {
			Log(fmt.Sprintf("Skipping route %s, no layout found at layouts/content/%s.pico", node.Path, node.Type))
			continue
		}

		props := map[string]any{
			"env":        envMap,
			"content":    structToMap(node),
			"allContent": []any{},
			// Auth state lives in the browser, so SSR always renders a
			// logged-out user; cms.js publishes the real value to Pattr
			// after hydration.
			"user": map[string]any{"loggedIn": false},
		}

		totalPages := 1
		pager := paginationForNode(siteConfig, node)
		if pager.variable != "" || templateUsesAllContent(contentLayout) {
			props["allContent"] = externalAllContent
		}
		if pager.variable != "" {
			value := pico.Eval(contentLayout, props, pager.variable)
			count, err := pageCount(value, pager.variable)
			if err != nil {
				return fmt.Errorf("can't paginate %s: %w", node.Path, err)
			}
			totalPages = count
		}

		for page := 1; page <= totalPages; page++ {
			pageNode := node
			if pager.variable != "" {
				pageNode.Pager = page
				pageNode.Path = pager.path(page)
				props["content"] = structToMap(pageNode)
			}
			pageHTML, err := renderPage(rootLayout, props)
			if err != nil {
				return fmt.Errorf("can't render %s: %w", pageNode.Path, err)
			}

			dest := filepath.Join(buildPath, pageNode.Path, "index.html")
			if err := os.MkdirAll(filepath.Dir(dest), os.ModePerm); err != nil {
				return fmt.Errorf("can't create folder for %s: %w", pageNode.Path, err)
			}
			if err := os.WriteFile(dest, []byte(pageHTML), 0644); err != nil {
				return fmt.Errorf("can't write page %s: %w", dest, err)
			}
			pageCounter++
		}
	}

	// Render a 404 page if a 404 layout exists.
	notFoundLayout := filepath.Join(layoutsDir, "content", "404.pico")
	if _, err := os.Stat(notFoundLayout); err == nil {
		props := map[string]any{
			"env":        envMap,
			"content":    map[string]any{"type": "404", "path": "/404", "fields": map[string]any{}},
			"allContent": []any{},
			"user":       map[string]any{"loggedIn": false},
		}
		if templateUsesAllContent(notFoundLayout) {
			props["allContent"] = externalAllContent
		}
		pageHTML, err := renderPage(rootLayout, props)
		if err != nil {
			return fmt.Errorf("can't render 404 page: %w", err)
		}
		Path404 = "404.html"
		if err := os.WriteFile(filepath.Join(buildPath, Path404), []byte(pageHTML), 0644); err != nil {
			return fmt.Errorf("can't write 404 page: %w", err)
		}
	}

	Log(fmt.Sprintf("Number of pages rendered: %d", pageCounter))
	return nil
}

var rePropDeclarations = regexp.MustCompile(`\bprop\s+([^;]+);`)

// templateUsesAllContent detects both single and comma-separated prop declarations.
func templateUsesAllContent(layoutPath string) bool {
	source, err := os.ReadFile(layoutPath)
	if err != nil {
		return false
	}
	for _, declaration := range rePropDeclarations.FindAllStringSubmatch(string(source), -1) {
		for _, name := range strings.Split(declaration[1], ",") {
			name = strings.TrimSpace(strings.SplitN(name, "=", 2)[0])
			if name == "allContent" {
				return true
			}
		}
	}
	return false
}

// writeAllContent serializes ContentNode directly so sourceFields retains its
// original nested key order. A map round-trip would sort those keys again.
func writeAllContent(buildPath string, allContent []ContentNode) error {
	data, err := json.Marshal(allContent)
	if err != nil {
		return fmt.Errorf("can't serialize allContent: %w", err)
	}
	dest := filepath.Join(buildPath, "core", "allContent.json")
	if err := os.MkdirAll(filepath.Dir(dest), os.ModePerm); err != nil {
		return fmt.Errorf("can't create shared content folder: %w", err)
	}
	if err := os.WriteFile(dest, data, 0644); err != nil {
		return fmt.Errorf("can't write shared content data: %w", err)
	}
	return nil
}

// structToMap converts a struct into a plain map via a JSON round trip so
// Pico can serialize values into the template scope and client payload.
func structToMap(v any) map[string]any {
	b, err := json.Marshal(v)
	if err != nil {
		return map[string]any{}
	}
	m := map[string]any{}
	if err := json.Unmarshal(b, &m); err != nil {
		return map[string]any{}
	}
	return m
}

// contentToMaps converts content nodes into plain values for Pico's template
// scope and client-side hydration payload.
func contentToMaps(content []ContentNode) []any {
	b, err := json.Marshal(content)
	if err != nil {
		return []any{}
	}
	result := []any{}
	if err := json.Unmarshal(b, &result); err != nil {
		return []any{}
	}
	return result
}

// renderPage runs Pico and assembles the final HTML document with the
// scoped styles, component scripts and the Pattr runtime. Pico itself
// injects the p-root-data hydration payload into the head.
func renderPage(rootLayout string, props map[string]any) (string, error) {
	markup, script, style := pico.RenderRoot(rootLayout, props)

	var headInject strings.Builder
	if strings.TrimSpace(style) != "" {
		headInject.WriteString("<style>\n" + style + "\n</style>\n")
	}

	var bodyInject strings.Builder
	bodyInject.WriteString("<script src=\"/core/pattr.js\"></script>\n")
	if strings.TrimSpace(script) != "" {
		bodyInject.WriteString("<script>\n" + script + "\n</script>\n")
	}
	bodyInject.WriteString(cmsLoaderScript(props["env"]))

	html := markup
	if headInject.Len() > 0 {
		if i := strings.Index(html, "</head>"); i != -1 {
			html = html[:i] + headInject.String() + html[i:]
		}
	}
	if i := strings.Index(html, "</body>"); i != -1 {
		html = html[:i] + bodyInject.String() + html[i:]
	} else {
		html += bodyInject.String()
	}
	return html, nil
}

// cmsLoaderScript emits an inline stub for the magic `user` value that
// lazy-loads the CMS bundle (core/cms/cms.js + core/cms/cms.css) the first
// time a visitor logs in, so anonymous readers never download the editor
// assets or /admin/data.json. The bundle is loaded eagerly for returning
// editors (token in localStorage), for local dev (where access is granted
// implicitly), and on a browser-OAuth callback (?code=...) so the code can
// be exchanged for a token. cms.js publishes the real `user` over this
// stub once it is loaded (see publishUser).
func cmsLoaderScript(envProp any) string {
	baseurl := "/"
	local := false
	oauth := false
	fingerprint := ""
	if env, ok := envProp.(map[string]any); ok {
		if v, ok := env["baseurl"].(string); ok && v != "" {
			baseurl = v
		}
		if v, ok := env["local"].(bool); ok {
			local = v
		}
		if v, ok := env["fingerprint"].(string); ok {
			fingerprint = v
		}
		// Detect a browser-OAuth callback (?code=...) so the CMS bundle
		// loads and exchanges the code even though no token exists yet.
		if cms, ok := env["cms"].(map[string]any); ok {
			provider, _ := cms["provider"].(string)
			appID, _ := cms["app_id"].(string)
			redirect, _ := cms["redirect_url"].(string)
			oauth = provider == "gitlab" && appID != "" && redirect != ""
		}
	}
	// The build fingerprint versions the data.json URL: stable within one
	// build (so the browser cache can serve it with no revalidation) but
	// different after every rebuild or deploy.
	dataURL := strings.TrimSuffix(baseurl, "/") + "/admin/data.json"
	if fingerprint != "" {
		dataURL += "?v=" + fingerprint
	}
	contentURL := strings.TrimSuffix(baseurl, "/") + "/core/allContent.json"
	if fingerprint != "" {
		contentURL += "?v=" + fingerprint
	}
	baseurlJSON, _ := json.Marshal(baseurl)
	localJSON, _ := json.Marshal(local)
	oauthJSON, _ := json.Marshal(oauth)
	dataURLJSON, _ := json.Marshal(dataURL)
	contentURLJSON, _ := json.Marshal(contentURL)
	return "<script>\n" + `
(function () {
  var BASE = ` + string(baseurlJSON) + `;
  var DATA_URL = ` + string(dataURLJSON) + `;
  var CONTENT_URL = ` + string(contentURLJSON) + `;
  window.plentiCmsDataUrl = DATA_URL;
  window.plentiCmsContentUrl = CONTENT_URL;
  function url(path) {
    return BASE.replace(/\/?$/, "/") + path.replace(/^\//, "");
  }
  // Pages whose layout declares the allContent prop already fetch the
  // content payload for rendering (Pattr external prop), so the CMS reuses
  // that copy instead of prefetching a duplicate download.
  var extPropsEl = document.querySelector("[p-external-props]");
  var PAGE_HAS_ALL_CONTENT = !!(extPropsEl && (extPropsEl.getAttribute("p-external-props") || "").indexOf("allContent") !== -1);
  // Start the CMS downloads as early as possible so they overlap the cms.js
  // download. The URLs carry the build fingerprint, so a cached copy is
  // only ever reused within the same deploy. The small metadata payload
  // (needed to mount the admin bar) is fetched first; the large content
  // list follows in the background.
  function prefetchData() {
    if (!window.plentiCmsDataPromise) {
      window.plentiCmsDataPromise = fetch(DATA_URL, { cache: "force-cache" }).then(function (res) {
        if (!res.ok) throw new Error("Failed to load CMS data (HTTP " + res.status + ")");
        return res.json();
      });
      // Avoid unhandled-rejection noise if cms.js never arrives to consume it.
      window.plentiCmsDataPromise.catch(function () {});
    }
    if (!PAGE_HAS_ALL_CONTENT && !window.plentiCmsContentPromise) {
      window.plentiCmsContentPromise = fetch(CONTENT_URL, { cache: "force-cache" }).then(function (res) {
        if (!res.ok) throw new Error("Failed to load CMS content (HTTP " + res.status + ")");
        return res.json();
      });
      window.plentiCmsContentPromise.catch(function () {});
    }
  }
  var loading = false;
  var ready = false;
  var queue = [];
  var loginRequested = false;
  function loadCms(cb) {
    prefetchData();
    if (ready) { if (cb) cb(); return; }
    if (cb) queue.push(cb);
    if (loading) return;
    loading = true;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url("/core/cms/cms.css");
    document.head.appendChild(link);
    var script = document.createElement("script");
    script.src = url("/core/cms/cms.js");
    script.onload = function () {
      ready = true;
      queue.forEach(function (cb) { cb(); });
      queue = [];
    };
    document.head.appendChild(script);
  }
  var stub = {
    loggedIn: false,
    provider: "",
    login: function () {
      if (loginRequested) return;
      loginRequested = true;
      // cms.js publishes the real user once its data is loaded and then
      // dispatches plenti:cms-auth. Listen BEFORE loading the bundle: with
      // the data prefetch in flight the auth event can fire (in microtasks
      // right after the script evaluates) before the script's load callback
      // runs, so attaching the listener there would miss it and swallow the
      // first click.
      var begun = false;
      var beginLogin = function () {
        if (begun) return;
        if (window.user && window.user !== stub && !window.user.loggedIn) {
          begun = true;
          window.user.login();
        }
      };
      window.addEventListener("plenti:cms-auth", beginLogin, { once: true });
      // If the bundle was already loaded and published the real user before
      // this click, the event is long gone; check again once loadCms settles.
      loadCms(beginLogin);
    },
    logout: function () {}
  };
  window.user = stub;
  if (window.Pattr && window.Pattr.data) {
    try { window.Pattr.data.user = stub; } catch (e) { /* scope is read-only */ }
  }
  if (` + string(localJSON) + ` && !localStorage.getItem("plenti_cms_local_logout")) loadCms();
  else if (` + string(oauthJSON) + ` && /[?&]code=/.test(window.location.search)) loadCms();
  else if (localStorage.getItem("plenti_cms_token") || localStorage.getItem("plenti_cms_oauth")) loadCms();
})();
` + "</script>\n"
}
