package app.volley;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Reads new texts from Google Messages' notifications, which works the same for
 * SMS and RCS, and answers through the notification's own Reply button.
 * Texts from anyone who is not in a game are dropped without being stored.
 */
public class ReplyListener extends NotificationListenerService {
    private static final Map<String, Notification.Action> replies = new ConcurrentHashMap<>();

    @Override
    public void onListenerConnected() {
        // Catch up on anything that arrived while the listener was not running.
        StatusBarNotification[] open = getActiveNotifications();
        if (open != null) for (StatusBarNotification n : open) onNotificationPosted(n);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (!MainActivity.MESSAGES.equals(sbn.getPackageName())) return;
        Notification n = sbn.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle extras = n.extras;
        // A conversation title means a group chat, where a bare number could be anyone's.
        if (extras.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION)) return;
        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        if (title == null) return;
        String name = title.toString();
        if (!Inbox.watching(this, name)) return;

        Notification.Action reply = replyAction(n);
        if (reply != null) replies.put(Inbox.key(name), reply);

        boolean added = false;
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (messages != null && messages.length > 0) {
            for (Parcelable m : messages) {
                if (!(m instanceof Bundle)) continue;
                Bundle b = (Bundle) m;
                CharSequence text = b.getCharSequence("text");
                // No sender means the phone's owner wrote it.
                boolean theirs = b.getCharSequence("sender") != null || b.getParcelable("sender_person") != null;
                if (theirs && text != null) added |= Inbox.add(this, name, text.toString(), b.getLong("time"));
            }
        } else {
            CharSequence text = extras.getCharSequence(Notification.EXTRA_TEXT);
            if (text != null) added = Inbox.add(this, name, text.toString(), sbn.getPostTime());
        }
        if (added) MainActivity.replyArrived();
    }

    private static Notification.Action replyAction(Notification n) {
        if (n.actions == null) return null;
        for (Notification.Action a : n.actions) {
            if (a.getRemoteInputs() == null) continue;
            for (RemoteInput r : a.getRemoteInputs()) if (r.getAllowFreeFormInput()) return a;
        }
        return null;
    }

    static boolean canReply(String name) {
        return replies.containsKey(Inbox.key(name));
    }

    /** Used only when the user taps Send. Each Reply button is used once. */
    static boolean reply(Context c, String name, String text) {
        Notification.Action a = replies.remove(Inbox.key(name));
        if (a == null) return false;
        Bundle typed = new Bundle();
        for (RemoteInput r : a.getRemoteInputs()) if (r.getAllowFreeFormInput()) typed.putCharSequence(r.getResultKey(), text);
        Intent fill = new Intent();
        RemoteInput.addResultsToIntent(a.getRemoteInputs(), fill, typed);
        try {
            a.actionIntent.send(c, 0, fill);
            return true;
        } catch (PendingIntent.CanceledException gone) {
            return false;
        }
    }
}
