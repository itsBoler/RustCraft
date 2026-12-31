package dev.ferroide.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

/**
 * Native Kotlin bridge exposed as `window.FerroNative` inside the offline WebView.
 * Provides real Android filesystem downloads, clipboard, sharing, device ABI info,
 * and Termux launcher integration.
 */
class FerroNativeBridge(private val context: Context) {

    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun isNativeAndroid(): Boolean = true

    @JavascriptInterface
    fun getDeviceInfoJson(): String {
        val abis = JSONArray()
        Build.SUPPORTED_ABIS.forEach { abis.put(it) }
        val json = JSONObject().apply {
            put("platform", "android-kotlin")
            put("offlineBundle", true)
            put("sdkInt", Build.VERSION.SDK_INT)
            put("release", Build.VERSION.RELEASE ?: "unknown")
            put("manufacturer", Build.MANUFACTURER ?: "Android")
            put("model", Build.MODEL ?: "Device")
            put("primaryAbi", Build.SUPPORTED_ABIS.firstOrNull() ?: "arm64-v8a")
            put("supportedAbis", abis)
            put("appVersion", "0.2.0-local")
        }
        return json.toString()
    }

    @JavascriptInterface
    fun saveBase64File(fileName: String, base64Data: String, mimeType: String?): Boolean {
        val cleanName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "ferroide_export.bin" }
        val cleanPayload = base64Data.substringAfter("base64,", base64Data)
        val safeMime = if (!mimeType.isNullOrBlank()) mimeType else "application/octet-stream"

        return try {
            val bytes = Base64.decode(cleanPayload, Base64.DEFAULT)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, cleanName)
                    put(MediaStore.Downloads.MIME_TYPE, safeMime)
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/FerroIDE")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return false
                resolver.openOutputStream(uri)?.use { out ->
                    out.write(bytes)
                } ?: return false
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            } else {
                @Suppress("DEPRECATION")
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "FerroIDE"
                )
                if (!dir.exists()) dir.mkdirs()
                FileOutputStream(File(dir, cleanName)).use { out ->
                    out.write(bytes)
                }
            }
            showToast("Saved Downloads/FerroIDE/$cleanName")
            true
        } catch (e: Exception) {
            showToast("Save failed: ${e.message}")
            false
        }
    }

    @JavascriptInterface
    fun copyToClipboard(text: String) {
        mainHandler.post {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(ClipData.newPlainText("FerroIDE", text))
            showToast("Copied to clipboard")
        }
    }

    @JavascriptInterface
    fun shareText(title: String, text: String) {
        mainHandler.post {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, text)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(Intent.createChooser(intent, title).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    @JavascriptInterface
    fun openTermux(): Boolean {
        return try {
            val intent = context.packageManager.getLaunchIntentForPackage("com.termux")
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            } else {
                showToast("Termux is not installed on this device")
                false
            }
        } catch (_: Exception) {
            showToast("Unable to launch Termux")
            false
        }
    }

    private fun showToast(message: String) {
        mainHandler.post {
            Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
        }
    }
}
