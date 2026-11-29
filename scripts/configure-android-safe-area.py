from pathlib import Path

# Capacitor generates MainActivity during `npx cap add android`.
# Keep the WebView inside the real Android system-bar insets instead of
# drawing the web header underneath the clock/network/battery indicators.
root = Path("android/app/src/main/java/com/bilocost/app")
root.mkdir(parents=True, exist_ok=True)
activity = root / "MainActivity.java"
activity.write_text("""package com.bilocost.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Draw edge-to-edge, then inset the complete WebView host exactly once.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.parseColor("#073F30"));
        getWindow().setNavigationBarColor(Color.parseColor("#073F30"));
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#073F30"));

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        View content = findViewById(android.R.id.content);
        if (content == null) {
            throw new IllegalStateException("Android content root was not created");
        }

        final int baseLeft = content.getPaddingLeft();
        final int baseTop = content.getPaddingTop();
        final int baseRight = content.getPaddingRight();
        final int baseBottom = content.getPaddingBottom();

        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            Insets safe = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
            );
            view.setPadding(
                baseLeft + safe.left,
                baseTop + safe.top,
                baseRight + safe.right,
                baseBottom + safe.bottom
            );
            // The host view owns the insets. Do not let the WebView add them again.
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(content);
    }
}
""", encoding="utf-8")

if not activity.is_file() or "WindowInsetsCompat.CONSUMED" not in activity.read_text(encoding="utf-8"):
    raise SystemExit("Native Android safe-area configuration was not generated")
print("Android system-bar insets are applied once to the WebView host; no CSS mask is used.")
