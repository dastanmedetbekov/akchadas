package com.akchadas.budget;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    @PluginMethod
    public void updateWidget(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(AkchadasWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(AkchadasWidgetProvider.KEY_BALANCE, call.getString("balanceText", "0 сом"))
            .putString(AkchadasWidgetProvider.KEY_INCOME, call.getString("incomeText", "+0"))
            .putString(AkchadasWidgetProvider.KEY_EXPENSE, call.getString("expenseText", "−0"))
            .putBoolean(AkchadasWidgetProvider.KEY_HIDE, Boolean.TRUE.equals(call.getBoolean("hideBalances", false)))
            .apply();

        AkchadasWidgetProvider.updateAllWidgets(ctx);

        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }
}
