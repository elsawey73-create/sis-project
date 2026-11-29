package com.unidex.app;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.ParcelUuid;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.UUID;

// Advertises the classroom beacon. Scanning uses @capacitor-community/bluetooth-le.
// The community plugin does not start legacy advertisements, so this stays local.
@CapacitorPlugin(
    name = "BleBeacon",
    permissions = {
        @Permission(strings = { Manifest.permission.BLUETOOTH_ADVERTISE }, alias = "advertise"),
        @Permission(strings = { Manifest.permission.BLUETOOTH_CONNECT }, alias = "connect")
    }
)
public class BleBeaconPlugin extends Plugin {
    static final UUID SERVICE_UUID = UUID.fromString("0000f11d-0000-1000-8000-00805f9b34fb");

    private boolean advertising = false;
    private String lastError = null;
    private PluginCall pending = null;
    private AdvertiseCallback callback;

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        if (needsRuntimePermission() && !permissionsGranted()) {
            requestPermissionForAliases(new String[] { "advertise", "connect" }, call, "permissionResult");
            return;
        }
        call.resolve(status());
    }

    @PluginMethod
    public void startAdvertising(PluginCall call) {
        Integer sessionId = call.getInt("sessionId");
        String token = call.getString("token");
        if (sessionId == null || sessionId < 0 || token == null || !token.matches("(?i)[0-9a-f]{8}")) {
            call.reject("BEACON_INVALID");
            return;
        }
        if (needsRuntimePermission() && !permissionsGranted()) {
            requestPermissionForAliases(new String[] { "advertise", "connect" }, call, "permissionResult");
            return;
        }
        byte[] payload = payload(sessionId, token);
        getActivity().runOnUiThread(() -> begin(call, payload));
    }

    @PluginMethod
    public void stopAdvertising(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            stop();
            call.resolve(status());
        });
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        if (needsRuntimePermission() && !permissionsGranted()) {
            lastError = "permission";
            call.resolve(status());
            return;
        }
        if ("startAdvertising".equals(call.getMethodName())) {
            Integer sessionId = call.getInt("sessionId");
            String token = call.getString("token");
            if (sessionId == null || token == null) {
                call.resolve(status());
                return;
            }
            byte[] payload = payload(sessionId, token);
            getActivity().runOnUiThread(() -> begin(call, payload));
            return;
        }
        call.resolve(status());
    }

    private void begin(PluginCall call, byte[] payload) {
        BluetoothAdapter adapter = adapter();
        BluetoothLeAdvertiser advertiser = adapter == null ? null : adapter.getBluetoothLeAdvertiser();
        if (adapter == null || advertiser == null) {
            advertising = false;
            lastError = adapter == null || !adapter.isEnabled() ? "off" : "unsupported";
            call.resolve(status());
            return;
        }
        if (!adapter.isEnabled()) {
            advertising = false;
            lastError = "off";
            call.resolve(status());
            return;
        }
        stop();
        pending = call;
        AdvertiseSettings settings = new AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
            .setConnectable(true)
            .setTimeout(0)
            .build();
        AdvertiseData data = new AdvertiseData.Builder()
            .setIncludeDeviceName(false)
            .addServiceUuid(new ParcelUuid(SERVICE_UUID))
            .addServiceData(new ParcelUuid(SERVICE_UUID), payload)
            .build();
        callback = new AdvertiseCallback() {
            @Override
            public void onStartSuccess(AdvertiseSettings settingsInEffect) {
                advertising = true;
                lastError = null;
                resolvePending();
            }

            @Override
            public void onStartFailure(int errorCode) {
                advertising = false;
                lastError = "failed";
                resolvePending();
            }
        };
        try {
            advertiser.startAdvertising(settings, data, callback);
        } catch (SecurityException error) {
            advertising = false;
            lastError = "permission";
            resolvePending();
        }
    }

    private void resolvePending() {
        if (pending == null) return;
        pending.resolve(status());
        pending = null;
    }

    private void stop() {
        BluetoothAdapter adapter = adapter();
        BluetoothLeAdvertiser advertiser = adapter == null ? null : adapter.getBluetoothLeAdvertiser();
        if (advertiser != null && callback != null) {
            try {
                advertiser.stopAdvertising(callback);
            } catch (SecurityException ignored) {
                lastError = "permission";
            }
        }
        callback = null;
        advertising = false;
    }

    private JSObject status() {
        BluetoothAdapter adapter = adapter();
        boolean enabled = false;
        boolean supported = false;
        try {
            enabled = adapter != null && adapter.isEnabled();
            supported = adapter != null && adapter.getBluetoothLeAdvertiser() != null;
        } catch (SecurityException error) {
            lastError = "permission";
        }
        JSObject result = new JSObject();
        result.put("supported", supported);
        result.put("enabled", enabled);
        result.put("permission", !needsRuntimePermission() || permissionsGranted());
        result.put("advertising", advertising);
        result.put("error", lastError);
        return result;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager == null ? null : manager.getAdapter();
    }

    private boolean needsRuntimePermission() {
        return Build.VERSION.SDK_INT >= 31;
    }

    private boolean permissionsGranted() {
        if (!needsRuntimePermission()) return true;
        Context context = getContext();
        return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_ADVERTISE) == PackageManager.PERMISSION_GRANTED
            && ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    static byte[] payload(int sessionId, String token) {
        byte[] bytes = new byte[8];
        bytes[0] = (byte) ((sessionId >>> 24) & 0xff);
        bytes[1] = (byte) ((sessionId >>> 16) & 0xff);
        bytes[2] = (byte) ((sessionId >>> 8) & 0xff);
        bytes[3] = (byte) (sessionId & 0xff);
        String hex = token.toLowerCase();
        for (int i = 0; i < 4; i++) {
            bytes[4 + i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
        }
        return bytes;
    }
}
