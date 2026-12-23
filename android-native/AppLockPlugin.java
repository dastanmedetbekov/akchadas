package com.akchadas.budget;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppLock")
public class AppLockPlugin extends Plugin {
    @PluginMethod
    public void authenticateDevice(PluginCall call) {
        Context ctx = getContext();
        KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
        if (km == null || !km.isDeviceSecure()) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Device lock not configured");
            call.resolve(res);
            return;
        }

        String title = call.getString("title", "akchadas");
        String subtitle = call.getString("subtitle", "");
        Intent intent = km.createConfirmDeviceCredentialIntent(title, subtitle);
        if (intent == null) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Unavailable");
            call.resolve(res);
            return;
        }

        startActivityForResult(call, intent, "onAuthResult");
    }

    @ActivityCallback
    private void onAuthResult(PluginCall call, ActivityResult result) {
        JSObject res = new JSObject();
        res.put("ok", result.getResultCode() == Activity.RESULT_OK);
        call.resolve(res);
    }
}
