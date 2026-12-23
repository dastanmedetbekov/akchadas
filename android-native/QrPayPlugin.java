package com.akchadas.budget;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

/**
 * Shares a generated payment QR PNG via FileProvider directly to banking apps
 * (MBank, DemirBank, O!Dengi, Optima, Bakai, MegaPay, etc.), and opens QR deep links.
 */
@CapacitorPlugin(name = "QrPay")
public class QrPayPlugin extends Plugin {
    @PluginMethod
    public void shareQrImageToBank(PluginCall call) {
        final String base64 = call.getString("base64");
        final String title = call.getString("title", "Pay via Bank QR");

        if (base64 == null || base64.trim().isEmpty()) {
            call.reject("Missing QR image data");
            return;
        }

        try {
            byte[] pngBytes = Base64.decode(base64, Base64.DEFAULT);
            File outFile = new File(getContext().getCacheDir(), "akchadas_qr_pay.png");
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(pngBytes);
                fos.flush();
            }

            Uri contentUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
            );

            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("image/png");
            sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            sendIntent.setClipData(ClipData.newRawUri("QR", contentUri));
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);

            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to share QR: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void openQrLink(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing URL");
            return;
        }

        try {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
            viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(viewIntent);

            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("No app can open this link: " + e.getMessage(), e);
        }
    }
}
