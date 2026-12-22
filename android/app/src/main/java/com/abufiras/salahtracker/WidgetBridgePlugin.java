package com.abufiras.salahtracker;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor e = ctx.getSharedPreferences(PrayerWidget.PREFS, Context.MODE_PRIVATE).edit();
        e.putString("items", call.getString("items", "[]"));
        e.putInt("total", call.getInt("total", -1));
        e.putString("day", call.getString("day", ""));
        e.putString("city", call.getString("city", ""));
        e.apply();
        PrayerWidget.refreshAll(ctx);
        call.resolve();
    }
}
