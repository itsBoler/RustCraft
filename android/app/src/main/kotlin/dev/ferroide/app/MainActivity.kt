package dev.ferroide.app

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.MimeTypeMap
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import java.io.InputStream

/**
 * Pure Kotlin Android host for FerroIDE.
 * Serves the entire statically exported app strictly from local APK assets (`assets/www/`)
 * via WebViewAssetLoader — 100% offline, zero external preview server required.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var lastBackPressMs = 0L

    companion object {
        private const val LOCAL_ORIGIN = "https://appassets.androidplatform.net"
        private const val ASSET_ROOT = "www"
        private const val ENTRY_URL = "$LOCAL_ORIGIN/index.html"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Match Acode Dark system bar appearance cleanly on Android 15 edge-to-edge
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#212121"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#141414"))
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Pad for status bar, navigation bar, and soft keyboard (keeps Acode QuickTools above IME)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val bottomInset = maxOf(bars.bottom, ime.bottom)
            v.setPadding(bars.left, bars.top, bars.right, bottomInset)
            insets
        }

        root.addView(webView)
        setContentView(root)

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/", LocalWwwPathHandler())
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100
        }

        if ((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        webView.addJavascriptInterface(FerroNativeBridge(this), "FerroNative")

        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: android.webkit.ConsoleMessage?): Boolean {
                if (consoleMessage != null) {
                    android.util.Log.d(
                        "FerroIDEWeb",
                        "${consoleMessage.messageLevel()}: ${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
                    )
                }
                return super.onConsoleMessage(consoleMessage)
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val url = request.url
                if (url.host == "appassets.androidplatform.net") {
                    return assetLoader.shouldInterceptRequest(url)
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest
            ): Boolean {
                // Keep navigation locked inside the local offline app bundle
                return request.url.host != "appassets.androidplatform.net"
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                injectNativeDownloadInterceptor(view)
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    val now = System.currentTimeMillis()
                    if (now - lastBackPressMs < 1800) {
                        finish()
                    } else {
                        lastBackPressMs = now
                        Toast.makeText(this@MainActivity, "Press back again to exit", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        })

        webView.loadUrl(ENTRY_URL)
    }

    /**
     * Intercepts `<a download="...">` clicks for `blob:` and `data:` URLs inside the WebView
     * and routes the payload directly to Kotlin's FerroNativeBridge to save in Downloads/FerroIDE/.
     */
    private fun injectNativeDownloadInterceptor(view: WebView?) {
        val script = """
            (function() {
              if (window.__ferroDownloadHooked || !window.FerroNative) return;
              window.__ferroDownloadHooked = true;
              const origClick = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() {
                try {
                  const href = this.getAttribute('href') || '';
                  const downloadName = this.getAttribute('download') || 'ferroide-export';
                  if (downloadName && (href.startsWith('data:') || href.startsWith('blob:'))) {
                    if (href.startsWith('data:')) {
                      const mime = (href.match(/^data:([^;,]+)/) || [])[1] || 'application/octet-stream';
                      window.FerroNative.saveBase64File(downloadName, href, mime);
                      return;
                    }
                    fetch(href)
                      .then(r => r.blob())
                      .then(blob => {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          if (typeof reader.result === 'string') {
                            window.FerroNative.saveBase64File(downloadName, reader.result, blob.type || 'application/octet-stream');
                          }
                        };
                        reader.readAsDataURL(blob);
                      })
                      .catch(() => {});
                    return;
                  }
                } catch (e) {}
                return origClick.apply(this, arguments);
              };
            })();
        """.trimIndent()
        view?.evaluateJavascript(script, null)
    }

    /**
     * Serves statically exported Next.js files from `assets/www/` with explicit HTTP 200 OK
     * responses, proper MIME/charset headers, binary-safe null encoding, and SPA fallback
     * restricted strictly to HTML routes.
     */
    private inner class LocalWwwPathHandler : WebViewAssetLoader.PathHandler {
        override fun handle(path: String): WebResourceResponse? {
            val clean = path.substringBefore('?').substringBefore('#').trimStart('/')
            val hasFileExtension = clean.substringAfterLast('/', clean).contains('.')
            val candidates = buildList {
                if (clean.isEmpty()) {
                    add("$ASSET_ROOT/index.html")
                } else {
                    add("$ASSET_ROOT/$clean")
                    if (clean.endsWith("/")) {
                        add("$ASSET_ROOT/${clean}index.html")
                    } else if (!hasFileExtension) {
                        add("$ASSET_ROOT/$clean/index.html")
                        add("$ASSET_ROOT/$clean.html")
                    }
                }
            }

            for (assetPath in candidates) {
                val stream: InputStream = try {
                    assets.open(assetPath)
                } catch (_: Exception) {
                    continue
                }
                val mime = resolveMimeType(assetPath)
                val encoding = if (isTextMime(mime)) "UTF-8" else null
                val cacheControl = if (assetPath.contains("/_next/static/")) {
                    "public, max-age=31536000, immutable"
                } else {
                    "no-cache"
                }
                val headers = mapOf(
                    "Content-Type" to if (encoding != null) "$mime; charset=utf-8" else mime,
                    "Access-Control-Allow-Origin" to "*",
                    "Cache-Control" to cacheControl
                )
                return WebResourceResponse(mime, encoding, 200, "OK", headers, stream)
            }

            // Never return HTML for missing CSS/JS/font/image assets
            if (hasFileExtension && !clean.endsWith(".html", ignoreCase = true)) {
                android.util.Log.w("FerroIDEAssets", "Missing static asset: $clean")
                return WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    404,
                    "Not Found",
                    mapOf("Content-Type" to "text/plain; charset=utf-8"),
                    "Not Found".byteInputStream()
                )
            }

            // Soft fallback to root index.html for unknown client routes
            return try {
                WebResourceResponse(
                    "text/html",
                    "UTF-8",
                    200,
                    "OK",
                    mapOf("Content-Type" to "text/html; charset=utf-8", "Cache-Control" to "no-cache"),
                    assets.open("$ASSET_ROOT/index.html")
                )
            } catch (_: Exception) {
                null
            }
        }

        private fun isTextMime(mime: String): Boolean =
            mime.startsWith("text/") ||
                mime == "application/javascript" ||
                mime == "application/json" ||
                mime == "application/manifest+json" ||
                mime == "image/svg+xml"

        private fun resolveMimeType(assetPath: String): String {
            val ext = assetPath.substringAfterLast('.', "").lowercase()
            return when (ext) {
                "html" -> "text/html"
                "js", "mjs" -> "application/javascript"
                "css" -> "text/css"
                "json" -> "application/json"
                "webmanifest" -> "application/manifest+json"
                "svg" -> "image/svg+xml"
                "png" -> "image/png"
                "jpg", "jpeg" -> "image/jpeg"
                "webp" -> "image/webp"
                "ico" -> "image/x-icon"
                "woff2" -> "font/woff2"
                "woff" -> "font/woff"
                "wasm" -> "application/wasm"
                "txt" -> "text/plain"
                else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
            }
        }
    }

    override fun onDestroy() {
        webView.removeJavascriptInterface("FerroNative")
        webView.destroy()
        super.onDestroy()
    }
}
