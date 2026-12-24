package com.halfclutch.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * A thin shell around the web game. The game files are inside the app, so it needs no internet permission at all.
 * What the phone does better than a web page is offered to the game as "HalfClutchApp": voice, vibration and keeping the screen on.
 */
public class MainActivity extends Activity {
    /** Address reserved by Android for files inside an app; it never reaches the network. */
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";

    private WebView web;
    private TextToSpeech tts;
    private boolean ttsReady;
    private Vibrator vibrator;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        if (Build.VERSION.SDK_INT >= 30) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        else if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        getWindow().setAttributes(lp);
        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        tts = new TextToSpeech(getApplicationContext(), status -> ttsReady = status == TextToSpeech.SUCCESS);
        open();
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(0xFF101316);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHapticFeedbackEnabled(false);
        web.setLongClickable(false);
        web.setOnLongClickListener(v -> true);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "HalfClutchApp");
        web.setWebViewClient(new Client());
        setContentView(web);
        fullscreen();
        web.requestFocus();
        web.loadUrl(START);
    }

    private void fullscreen() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) fullscreen();
    }

    /** The game decides first: pause, go one page back, or let the app close. */
    private void back() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("window.hcBack ? window.hcBack() : false", used -> { if (!"true".equals(used)) finish(); });
    }

    /** Older phones only. Android 16 and newer call the listener registered in onCreate instead. */
    @Override
    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    public void onBackPressed() { back(); }

    @Override
    protected void onPause() {
        if (tts != null) tts.stop();
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        fullscreen();
    }

    @Override
    protected void onDestroy() {
        if (tts != null) tts.shutdown();
        if (web != null) { web.removeJavascriptInterface("HalfClutchApp"); web.destroy(); web = null; }
        super.onDestroy();
    }

    /** Serves the game from the app's own files and sends real web links to the browser. */
    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (!HOST.equals(u.getHost())) return "data".equals(u.getScheme()) || "blob".equals(u.getScheme()) ? null : missing();
            String path = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
            if (path.contains("..")) return missing();
            try {
                Map<String, String> head = new HashMap<>();
                head.put("Cache-Control", "no-cache");
                String type = type(path);
                return new WebResourceResponse(type, type.startsWith("text") || type.contains("json") ? "utf-8" : null, 200, "OK", head, getAssets().open("www" + path));
            } catch (IOException e) {
                return missing();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException ignored) { /* no browser installed */ }
            }
            return true;
        }

        /** Android may take the page away when memory is short. Start it again instead of crashing. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            view.destroy();
            web = null;
            if (!isFinishing() && !isDestroyed()) open();
            return true;
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
        }

        private String type(String p) {
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js")) return "text/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".svg")) return "image/svg+xml";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".woff2")) return "font/woff2";
            if (p.endsWith(".mp3")) return "audio/mpeg";
            if (p.endsWith(".webmanifest") || p.endsWith(".json")) return "application/json";
            return "application/octet-stream";
        }
    }

    /** What the game can ask the phone to do. */
    public class Bridge {
        @JavascriptInterface
        public void speak(String text, String lang) {
            runOnUiThread(() -> {
                if (!ttsReady || text == null) return;
                boolean hindi = lang != null && lang.startsWith("hi"); // the game sends "hi-IN" or "en-IN"
                Locale want = new Locale(hindi ? "hi" : "en", "IN");
                if (tts.isLanguageAvailable(want) < TextToSpeech.LANG_AVAILABLE) {
                    if (hindi) return; // better silent than Hindi read by an English voice
                    want = Locale.ENGLISH;
                }
                tts.setLanguage(want);
                tts.setSpeechRate(1.02f);
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "hc");
            });
        }

        @JavascriptInterface
        public void hush() {
            runOnUiThread(() -> { if (ttsReady) tts.stop(); });
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void buzz(int ms) {
            if (vibrator == null || !vibrator.hasVibrator()) return;
            int t = Math.max(1, Math.min(400, ms));
            if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createOneShot(t, t < 30 ? 90 : 190));
            else vibrator.vibrate(t);
        }

        @JavascriptInterface
        public void keepAwake(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }
}
