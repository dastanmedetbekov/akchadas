package com.akchadas.budget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class AkchadasWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NAME = "akchadas_widget_prefs";
    public static final String KEY_BALANCE = "balance_text";
    public static final String KEY_INCOME = "income_text";
    public static final String KEY_EXPENSE = "expense_text";
    public static final String KEY_HIDE = "hide_balances";
    public static final String EXTRA_ACTION = "akchadas_action";

    private static PendingIntent createActionIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (action != null) {
            intent.putExtra(EXTRA_ACTION, action);
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, AkchadasWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateSingleWidget(context, mgr, id);
            }
        }
    }

    private static void updateSingleWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean hide = prefs.getBoolean(KEY_HIDE, false);
        String bal = hide ? "••••••" : prefs.getString(KEY_BALANCE, "0 сом");
        String inc = hide ? "•••" : prefs.getString(KEY_INCOME, "+0");
        String exp = hide ? "•••" : prefs.getString(KEY_EXPENSE, "−0");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_akchadas);
        views.setTextViewText(R.id.widget_balance, bal);
        views.setTextViewText(R.id.widget_income, inc);
        views.setTextViewText(R.id.widget_expense, exp);

        views.setOnClickPendingIntent(R.id.widget_root, createActionIntent(context, null, 2000));
        views.setOnClickPendingIntent(R.id.widget_btn_expense, createActionIntent(context, "expense", 2001));
        views.setOnClickPendingIntent(R.id.widget_btn_income, createActionIntent(context, "income", 2002));
        views.setOnClickPendingIntent(R.id.widget_btn_qr, createActionIntent(context, "qrVault", 2003));

        mgr.updateAppWidget(appWidgetId, views);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, id);
        }
    }
}
