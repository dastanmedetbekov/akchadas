package com.akchadas.budget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

@CapacitorPlugin(name = "Reminder")
public class ReminderPlugin extends Plugin {
    private static final int MAX_SLOTS = 24;

    private void cancelAll(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        for (int i = 0; i < MAX_SLOTS; i++) {
            Intent intent = new Intent(ctx, ReminderReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(
                ctx,
                1001 + i,
                intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
    }

    @PluginMethod
    public void clearReminders(PluginCall call) {
        cancelAll(getContext());
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void syncReminders(PluginCall call) {
        Context ctx = getContext();
        cancelAll(ctx);

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        JSArray items = call.getArray("items");
        int scheduled = 0;

        if (am != null && items != null) {
            long now = System.currentTimeMillis();
            for (int i = 0; i < Math.min(items.length(), MAX_SLOTS); i++) {
                try {
                    JSONObject obj = items.getJSONObject(i);
                    long triggerAt = obj.optLong("triggerAtMs", 0L);
                    String title = obj.optString("title", "");
                    String body = obj.optString("body", "");
                    if (triggerAt <= now || title.isEmpty()) continue;

                    Intent intent = new Intent(ctx, ReminderReceiver.class);
                    intent.putExtra("title", title);
                    intent.putExtra("body", body);
                    intent.putExtra("notif_id", 1001 + i);

                    PendingIntent pi = PendingIntent.getBroadcast(
                        ctx,
                        1001 + i,
                        intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    );

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                    } else {
                        am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                    }
                    scheduled++;
                } catch (Exception ignored) {
                }
            }
        }

        JSObject res = new JSObject();
        res.put("scheduled", scheduled);
        call.resolve(res);
    }
}
