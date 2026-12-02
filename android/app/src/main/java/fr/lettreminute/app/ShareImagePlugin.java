package fr.lettreminute.app;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * A result card drawn by the game, handed to the share sheet with its line of
 * text: Capacitor's Share plugin shares only files already on disk, and the
 * Filesystem plugin would ship a whole module for one write. The picture goes
 * to the cache, which the app's FileProvider already serves (`file_paths.xml`).
 */
@CapacitorPlugin(name = "ShareImage")
public class ShareImagePlugin extends Plugin {

    @PluginMethod
    public void share(PluginCall call) {
        String base64 = call.getString("png", "");
        String text = call.getString("text", "");
        String title = call.getString("title", "");
        try {
            File folder = new File(getContext().getCacheDir(), "share");
            if (!folder.exists() && !folder.mkdirs()) throw new Exception("no cache folder");
            File file = new File(folder, "lettre-minute.png");
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            if (!text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, title.isEmpty() ? null : title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception error) {
            call.reject("share failed", error);
        }
    }
}
