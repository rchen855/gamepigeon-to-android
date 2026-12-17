package app.volley;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.lang.ref.WeakReference;

/** Shows the bundled game pages and lets them talk to Google Messages. */
public class MainActivity extends Activity {
    static final String MESSAGES = "com.google.android.apps.messaging";
    // Reserved by Google for pages served from inside an app. Nothing is fetched from it.
    private static final String HOST = "appassets.androidplatform.net";
    private static WeakReference<MainActivity> showing = new WeakReference<>(null);

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF1F4D46);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new Pages());
        web.addJavascriptInterface(new Phone(), "VolleyPhone");
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        showing = new WeakReference<>(this);
        checkReplies();
    }

    @Override
    protected void onPause() {
        showing.clear();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.volleyBack ? volleyBack() : false", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    private void checkReplies() {
        web.evaluateJavascript("window.volleyCheck && volleyCheck()", null);
    }

    /** Called by the listener when a reply lands while the app may be open. */
    static void replyArrived() {
        MainActivity a = showing.get();
        if (a != null) a.runOnUiThread(a::checkReplies);
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String name = uri.getLastPathSegment();
            if (HOST.equals(uri.getHost()) && name != null) {
                try {
                    return new WebResourceResponse(type(name), "utf-8", getAssets().open(name));
                } catch (IOException missing) {
                    // falls through to the empty answer
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true; // there is only one page
        }

        private String type(String name) {
            if (name.endsWith(".html")) return "text/html";
            if (name.endsWith(".js")) return "text/javascript";
            if (name.endsWith(".css")) return "text/css";
            if (name.endsWith(".png")) return "image/png";
            return "application/json";
        }
    }

    /** window.VolleyPhone in docs/app.js. Runs on a background thread. */
    private class Phone {
        @JavascriptInterface
        public boolean canListen() {
            return getSystemService(NotificationManager.class)
                    .isNotificationListenerAccessGranted(new ComponentName(MainActivity.this, ReplyListener.class));
        }

        @JavascriptInterface
        public void askToListen() {
            startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
        }

        @JavascriptInterface
        public void watch(String namesJson) {
            Inbox.watch(MainActivity.this, namesJson);
        }

        @JavascriptInterface
        public String takeInbox() {
            return Inbox.take(MainActivity.this);
        }

        @JavascriptInterface
        public boolean canReply(String name) {
            return ReplyListener.canReply(name);
        }

        @JavascriptInterface
        public boolean reply(String name, String text) {
            return ReplyListener.reply(MainActivity.this, name, text);
        }

        /** Opens the conversation with the text filled in. The user presses send. */
        @JavascriptInterface
        public void compose(String number, String text) {
            Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(number)))
                    .putExtra("sms_body", text);
            try {
                startActivity(new Intent(i).setPackage(MESSAGES));
            } catch (ActivityNotFoundException noGoogleMessages) {
                try {
                    startActivity(i);
                } catch (ActivityNotFoundException noSmsApp) {
                    startActivity(Intent.createChooser(
                            new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null));
                }
            }
        }
    }
}
