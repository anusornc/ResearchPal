package com.anusornc.researchpal;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalSpeechPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
