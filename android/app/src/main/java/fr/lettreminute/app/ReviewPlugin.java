package fr.lettreminute.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.review.ReviewInfo;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;

/**
 * Google's in-app review sheet, in two steps: asking the store for it takes a
 * network trip, and a sheet opened at the end of one could land on a run
 * started meanwhile. Google decides whether anything shows, and never says.
 */
@CapacitorPlugin(name = "Review")
public class ReviewPlugin extends Plugin {

    private ReviewManager manager;
    private ReviewInfo info;

    @PluginMethod
    public void prepare(PluginCall call) {
        if (manager == null) manager = ReviewManagerFactory.create(getContext());
        manager.requestReviewFlow().addOnCompleteListener((task) -> {
            info = task.isSuccessful() ? task.getResult() : null;
            JSObject result = new JSObject();
            result.put("ready", info != null);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void show(PluginCall call) {
        ReviewInfo prepared = info;
        info = null;
        if (prepared == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() ->
            manager.launchReviewFlow(getActivity(), prepared).addOnCompleteListener((task) -> call.resolve())
        );
    }
}
