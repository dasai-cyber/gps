package cl.flotagps.conductor;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GpsBackgroundPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
