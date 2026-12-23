package com.akchadas.budget;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Receives Android ACTION_SEND intents (PDF receipts, receipt images, or text)
 * from MBank, DemirBank, and other apps and forwards them cleanly to the web layer.
 */
@CapacitorPlugin(name = "ShareReceipt")
public class ShareReceiptPlugin extends Plugin {
    private static final ConcurrentLinkedQueue<JSObject> PENDING = new ConcurrentLinkedQueue<>();
    private static final ConcurrentLinkedQueue<String> PENDING_WIDGET_ACTIONS = new ConcurrentLinkedQueue<>();
    private static volatile ShareReceiptPlugin instance;

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    @PluginMethod
    public void consumePendingReceipt(PluginCall call) {
        JSObject next = PENDING.poll();
        if (next != null) {
            JSObject res = new JSObject();
            res.put("hasPending", true);
            res.put("mimeType", next.getString("mimeType", "application/pdf"));
            res.put("fileName", next.getString("fileName", ""));
            if (next.has("base64")) res.put("base64", next.getString("base64"));
            if (next.has("text")) res.put("text", next.getString("text"));
            call.resolve(res);
        } else {
            JSObject res = new JSObject();
            res.put("hasPending", false);
            call.resolve(res);
        }
    }

    @PluginMethod
    public void consumePendingWidgetAction(PluginCall call) {
        String action = PENDING_WIDGET_ACTIONS.poll();
        JSObject res = new JSObject();
        if (action != null && !action.isEmpty()) {
            res.put("hasAction", true);
            res.put("action", action);
        } else {
            res.put("hasAction", false);
        }
        call.resolve(res);
    }

    public static void handleWidgetIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(AkchadasWidgetProvider.EXTRA_ACTION);
        if (action == null || action.isEmpty()) return;
        intent.removeExtra(AkchadasWidgetProvider.EXTRA_ACTION);
        PENDING_WIDGET_ACTIONS.add(action);
        ShareReceiptPlugin inst = instance;
        if (inst != null) {
            JSObject payload = new JSObject();
            payload.put("action", action);
            inst.notifyListeners("widgetAction", payload, true);
        }
    }

    public static void handleIntent(Context ctx, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action)) return;

        String mimeType = intent.getType();
        if (mimeType == null) mimeType = "application/octet-stream";

        Uri streamUri;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        } else {
            streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }

        JSObject payload = new JSObject();
        payload.put("mimeType", mimeType);

        if (streamUri != null) {
            try {
                ContentResolver cr = ctx.getContentResolver();
                String resolvedMime = cr.getType(streamUri);
                if (resolvedMime != null && !resolvedMime.isEmpty()) {
                    payload.put("mimeType", resolvedMime);
                }
                payload.put("fileName", queryFileName(cr, streamUri));

                try (InputStream is = cr.openInputStream(streamUri)) {
                    if (is == null) return;
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int read;
                    int total = 0;
                    // Guard against absurdly huge files (50 MB limit)
                    while ((read = is.read(buf)) != -1 && total < 50 * 1024 * 1024) {
                        baos.write(buf, 0, read);
                        total += read;
                    }
                    String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                    payload.put("base64", b64);
                }
            } catch (Exception e) {
                return;
            }
        } else {
            CharSequence sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (sharedText == null || sharedText.length() == 0) return;
            payload.put("mimeType", "text/plain");
            payload.put("text", sharedText.toString());
        }

        PENDING.add(payload);

        // Clear action so configuration changes / resume don't replay the same intent
        intent.setAction(Intent.ACTION_MAIN);

        ShareReceiptPlugin inst = instance;
        if (inst != null) {
            inst.notifyListeners("receiptReady", payload, true);
        }
    }

    private static String queryFileName(ContentResolver cr, Uri uri) {
        try (Cursor c = cr.query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = c.getString(idx);
                    if (name != null) return name;
                }
            }
        } catch (Exception ignored) {
        }
        String last = uri.getLastPathSegment();
        return last != null ? last : "receipt";
    }
}
