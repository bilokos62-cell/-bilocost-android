from pathlib import Path

target = Path("android/app/src/main/java/com/bilocost/app/MainActivity.java")
target.parent.mkdir(parents=True, exist_ok=True)

source = """package com.bilocost.app;

import android.os.Bundle;
import android.view.View;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Android 15 enforces edge-to-edge for apps targeting API 35.
        // Keep the WebView inside the safe drawing area instead of allowing
        // page content to scroll behind the status and navigation bars.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        View content = findViewById(android.R.id.content);
        if (content == null) {
            throw new IllegalStateException("Android content root is unavailable");
        }

        final int baseLeft = content.getPaddingLeft();
        final int baseTop = content.getPaddingTop();
        final int baseRight = content.getPaddingRight();
        final int baseBottom = content.getPaddingBottom();

        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            int safeBars = WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout();
            Insets insets = windowInsets.getInsets(safeBars);

            view.setPadding(
                    baseLeft + insets.left,
                    baseTop + insets.top,
                    baseRight + insets.right,
                    baseBottom + insets.bottom
            );

            // Consume only system-bar/cutout insets after applying them once
            // to the WebView container. Preserve IME and other inset types.
            return new WindowInsetsCompat.Builder(windowInsets)
                    .setInsets(safeBars, Insets.NONE)
                    .build();
        });

        ViewCompat.requestApplyInsets(content);
    }
}
"""
target.write_text(source, encoding="utf-8")
print(f"Configured native safe-area handling: {target}")
