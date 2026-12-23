package com.akchadas.budget;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int CAMERA_REQ_CODE = 2042;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeHttpPlugin.class);
        registerPlugin(WifiSyncPlugin.class);
        registerPlugin(ShareReceiptPlugin.class);
        registerPlugin(ReminderPlugin.class);
        registerPlugin(AppLockPlugin.class);
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(QrPayPlugin.class);
        super.onCreate(savedInstanceState);

        lockWebViewViewport();
        ShareReceiptPlugin.handleIntent(this, getIntent());
        ShareReceiptPlugin.handleWidgetIntent(getIntent());

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.CAMERA}, CAMERA_REQ_CODE);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        ShareReceiptPlugin.handleIntent(this, intent);
        ShareReceiptPlugin.handleWidgetIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        lockWebViewViewport();
    }

    private void lockWebViewViewport() {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        WebSettings settings = webView.getSettings();
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(true);
    }
}
