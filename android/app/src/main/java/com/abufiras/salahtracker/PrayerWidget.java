package com.abufiras.salahtracker;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class PrayerWidget extends AppWidgetProvider {
    public static final String PREFS = "prayer_widget";

    public static void refreshAll(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, PrayerWidget.class));
        if (ids.length > 0) draw(ctx, m, ids);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) { draw(ctx, m, ids); }

    static void draw(Context ctx, AppWidgetManager m, int[] ids) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis(), nextAt = 0;
        String name = "", time = "";
        try {
            JSONArray a = new JSONArray(sp.getString("items", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                long at = o.getLong("at");
                if (at > now) {
                    nextAt = at; name = o.getString("n");
                    time = new SimpleDateFormat("h:mm a", new Locale("ar", "SA", "nu-latn")).format(new Date(at)).replace("AM", "ص").replace("PM", "م");
                    break;
                }
            }
        } catch (Exception ignored) { }
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        int total = today.equals(sp.getString("day", "")) ? sp.getInt("total", -1) : (sp.getInt("total", -1) < 0 ? -1 : 0);
        Intent open = new Intent(ctx, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.prayer_widget);
            v.setTextViewText(R.id.w_next, name.isEmpty() ? "افتح التطبيق لتحديث المواقيت" : "الصلاة القادمة: " + name);
            v.setTextViewText(R.id.w_time, time);
            v.setTextViewText(R.id.w_total, total < 0 ? "" : "مجموع اليوم: " + total + " من 100");
            v.setTextViewText(R.id.w_city, sp.getString("city", ""));
            v.setOnClickPendingIntent(R.id.w_root, pi);
            m.updateAppWidget(id, v);
        }
        if (nextAt > 0) {
            try {
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                Intent u = new Intent(ctx, PrayerWidget.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
                PendingIntent up = PendingIntent.getBroadcast(ctx, 1, u, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                am.set(AlarmManager.RTC, nextAt + 60000, up);
            } catch (Exception ignored) { }
        }
    }
}
