// Generated into the Android project only for the local memory-analysis APK.
package com.deviceservicehub.diagnostics

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Debug
import android.os.Process
import android.os.SystemClock
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

class MemoryMapReceiver : BroadcastReceiver() {
  private fun mappingName(line: String): String? {
    val dash = line.indexOf('-')
    val space = line.indexOf(' ')
    if (dash <= 0 || space <= dash || line[0] !in "0123456789abcdef") return null
    var cursor = 0
    repeat(5) {
      while (cursor < line.length && !line[cursor].isWhitespace()) cursor++
      while (cursor < line.length && line[cursor].isWhitespace()) cursor++
    }
    val name = if (cursor < line.length) line.substring(cursor).trimEnd() else "[anonymous]"
    return when {
      name.startsWith('/') -> name.substringAfterLast('/')
      name.startsWith('[') && name.contains('/') -> name.substringBefore('/') + name.substringAfterLast('/')
      else -> name
    }
  }

  private class Totals {
    var mappings = 0L
    val values = mutableMapOf<String, Long>()
    fun json(name: String): JSONObject = JSONObject().apply {
      put("name", name)
      put("mappings", mappings)
      for ((key, value) in values) put(key, value)
    }
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (context.packageName != "com.deviceservicehub.app.profile") return
    val sample = intent.getStringExtra("sample") ?: return
    if (sample.isEmpty() || sample.length > 80 || !sample.all { it in 'a'..'z' || it in '0'..'9' || it == '-' }) return
    val started = SystemClock.elapsedRealtime()
    val nativeAllocated = Debug.getNativeHeapAllocatedSize()
    val groups = linkedMapOf<String, Totals>()
    val fields = setOf("Size", "Rss", "Pss", "Private_Clean", "Private_Dirty", "SwapPss")
    var current: Totals? = null
    try {
      // Stream metadata only. No memory contents, addresses, credentials or
      // full application file paths are exported. No explicit GC is requested.
      File("/proc/self/smaps").bufferedReader().use { reader ->
        reader.forEachLine { line ->
          val name = mappingName(line)
          if (name != null) {
            current = groups.getOrPut(name) { Totals() }.also { it.mappings++ }
          } else {
            val key = line.substringBefore(':')
            if (key in fields) {
              val value = line.substringAfter(':').trim().substringBefore(' ').toLongOrNull()
              if (value != null) current?.let { it.values[key] = (it.values[key] ?: 0L) + value }
            }
          }
        }
      }
      val rows = JSONArray()
      for ((name, totals) in groups) rows.put(totals.json(name))
      val report = JSONObject().apply {
        put("schemaVersion", 1)
        put("reader", "linear-v1")
        put("sample", sample)
        put("package", context.packageName)
        put("pid", Process.myPid())
        put("bootTimeMs", started)
        put("nativeAllocatedBytesBeforeRead", nativeAllocated)
        put("nativeAllocatedBytesAfterRead", Debug.getNativeHeapAllocatedSize())
        put("readDurationMs", SystemClock.elapsedRealtime() - started)
        put("rows", rows)
      }
      resultCode = Activity.RESULT_OK
      resultData = report.toString()
    } catch (_: Exception) {
      resultCode = Activity.RESULT_CANCELED
      resultData = "memory-metadata-unavailable"
    }
  }
}
