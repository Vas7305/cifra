package com.unchainedbusiness.cifra;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Writes Cifra's safety copies into a folder the user picks with the system file
 * picker. The folder grant is persisted, so backups keep working across restarts.
 * The JS side lives in src/lib/backup.ts.
 */
@CapacitorPlugin(name = "BackupFolder")
public class BackupFolderPlugin extends Plugin {

    private static final String PREFS = "cifra-backup";
    private static final String KEY_TREE = "tree";
    private static final int GRANT = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(GRANT | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, intent, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri tree = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || tree == null) {
            call.reject("Folder selection cancelled", "CANCELLED");
            return;
        }
        try {
            resolver().takePersistableUriPermission(tree, GRANT);
        } catch (SecurityException e) {
            call.reject("Cannot keep access to that folder", "NO_ACCESS", e);
            return;
        }
        Uri previous = storedTree();
        if (previous != null && !previous.equals(tree)) release(previous);
        prefs().edit().putString(KEY_TREE, tree.toString()).apply();
        call.resolve(describe(tree));
    }

    @PluginMethod
    public void status(PluginCall call) {
        Uri tree = grantedTree();
        call.resolve(tree == null ? new JSObject() : describe(tree));
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Uri tree = storedTree();
        if (tree != null) release(tree);
        prefs().edit().remove(KEY_TREE).apply();
        call.resolve();
    }

    @PluginMethod
    public void write(PluginCall call) {
        String fileName = call.getString("fileName");
        String data = call.getString("data");
        Uri tree = grantedTree();
        if (fileName == null || data == null || tree == null) {
            call.reject("No backup folder", "NO_FOLDER");
            return;
        }
        try {
            Uri file = findChild(tree, fileName);
            if (file == null) {
                Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                file = DocumentsContract.createDocument(resolver(), parent, "application/json", fileName);
            }
            if (file == null) throw new IOException("Cannot create " + fileName);
            // "wt" truncates, so a shorter copy never keeps the tail of the old one.
            try (OutputStream out = resolver().openOutputStream(file, "wt")) {
                if (out == null) throw new IOException("Cannot open " + fileName);
                out.write(data.getBytes(StandardCharsets.UTF_8));
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Backup write failed", "WRITE_FAILED", e);
        }
    }

    @PluginMethod
    public void list(PluginCall call) {
        Uri tree = grantedTree();
        if (tree == null) {
            call.reject("No backup folder", "NO_FOLDER");
            return;
        }
        JSArray files = new JSArray();
        try (Cursor cursor = children(tree)) {
            while (cursor != null && cursor.moveToNext()) files.put(cursor.getString(1));
        } catch (Exception e) {
            call.reject("Cannot list backup folder", "LIST_FAILED", e);
            return;
        }
        JSObject result = new JSObject();
        result.put("files", files);
        call.resolve(result);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String fileName = call.getString("fileName");
        Uri tree = grantedTree();
        if (fileName == null || tree == null) {
            call.reject("No backup folder", "NO_FOLDER");
            return;
        }
        try {
            Uri file = findChild(tree, fileName);
            if (file != null) DocumentsContract.deleteDocument(resolver(), file);
            call.resolve();
        } catch (Exception e) {
            call.reject("Cannot delete " + fileName, "REMOVE_FAILED", e);
        }
    }

    private Cursor children(Uri tree) {
        Uri uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        return resolver().query(uri, new String[] { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME }, null, null, null);
    }

    private Uri findChild(Uri tree, String fileName) {
        try (Cursor cursor = children(tree)) {
            while (cursor != null && cursor.moveToNext()) {
                if (fileName.equals(cursor.getString(1))) {
                    return DocumentsContract.buildDocumentUriUsingTree(tree, cursor.getString(0));
                }
            }
        }
        return null;
    }

    private JSObject describe(Uri tree) {
        String treeId = DocumentsContract.getTreeDocumentId(tree);
        String name = null;
        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, treeId);
        try (Cursor cursor = resolver().query(doc, new String[] { Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
        } catch (Exception ignored) {
            // Fall back to the id, e.g. "primary:Documents/Cifra" → "Cifra".
        }
        if (name == null) name = treeId.substring(Math.max(treeId.lastIndexOf('/'), treeId.lastIndexOf(':')) + 1);
        JSObject result = new JSObject();
        result.put("name", name);
        return result;
    }

    /** The stored folder, only while the app still holds write access to it. */
    private Uri grantedTree() {
        Uri tree = storedTree();
        if (tree == null) return null;
        for (UriPermission permission : resolver().getPersistedUriPermissions()) {
            if (permission.getUri().equals(tree) && permission.isWritePermission()) return tree;
        }
        return null;
    }

    private Uri storedTree() {
        String value = prefs().getString(KEY_TREE, null);
        return value == null ? null : Uri.parse(value);
    }

    private void release(Uri tree) {
        try {
            resolver().releasePersistableUriPermission(tree, GRANT);
        } catch (SecurityException ignored) {
            // Already revoked by the user or the system.
        }
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }
}
