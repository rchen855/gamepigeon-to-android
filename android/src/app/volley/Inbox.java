package app.volley;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Locale;

/** Texts from people being played, kept only until the game page collects them. */
final class Inbox {
    private static final int MOST = 50;

    private Inbox() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("inbox", Context.MODE_PRIVATE);
    }

    static String key(String name) {
        return name.trim().toLowerCase(Locale.ROOT);
    }

    static synchronized void watch(Context c, String namesJson) {
        prefs(c).edit().putString("watch", namesJson).apply();
    }

    static synchronized boolean watching(Context c, String name) {
        try {
            JSONArray names = new JSONArray(prefs(c).getString("watch", "[]"));
            for (int i = 0; i < names.length(); i++) if (key(names.getString(i)).equals(key(name))) return true;
        } catch (JSONException bad) {
            // treated as an empty list
        }
        return false;
    }

    /** stamp is the message's own time. A notification is re-posted with old messages still in it,
     *  and a text from before the board was sent must not count as a move. */
    static synchronized boolean add(Context c, String name, String text, long stamp) {
        SharedPreferences p = prefs(c);
        String seen = "seen:" + key(name);
        if (stamp <= p.getLong(seen, 0)) return false;
        try {
            JSONArray all = new JSONArray(p.getString("texts", "[]"));
            all.put(new JSONObject().put("from", name).put("text", text).put("at", Math.min(stamp, System.currentTimeMillis())));
            while (all.length() > MOST) all.remove(0);
            p.edit().putString("texts", all.toString()).putLong(seen, stamp).apply();
            return true;
        } catch (JSONException bad) {
            p.edit().remove("texts").apply();
            return false;
        }
    }

    static synchronized String take(Context c) {
        String texts = prefs(c).getString("texts", "[]");
        prefs(c).edit().remove("texts").apply();
        return texts;
    }
}
