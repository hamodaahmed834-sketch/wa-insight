// wa-insight runtime for Kotlin / Android.
//
// Drop this file and the model JSON (wa-insight-model.json) into the app's
// assets, then:
//
//   val model = InsightRuntime.load(assets.open("wa-insight-model.json").bufferedReader().readText())
//   val scores = model.classify("مش زعلان بس كلامك وجعني")
//   // {question=0.01, reproach=0.94, ...}
//
// It mirrors runtime/wa-insight-runtime.js exactly: same normalisation, same
// hash, same arithmetic. No third-party dependency beyond org.json, which ships
// with Android.
//
// Honest note: this file is written to match the JavaScript runtime but was not
// compiled in the environment where the model was trained. Compile it before
// shipping; the numbers it produces should match the web page on the same text.

package com.alshref.wainsight

import org.json.JSONObject

class InsightRuntime(
    private val labels: List<String>,
    private val buckets: Int,
    private val scales: DoubleArray,
    private val bias: DoubleArray,
    private val weights: HashMap<Int, IntArray>,
) {
    companion object {
        private val DIACRITICS = Regex("[\\u0610-\\u061A\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]")
        private val INVISIBLE = Regex("[\\u200B-\\u200F\\u061C\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]")
        private val AR_DIGITS = Regex("[\\u0660-\\u0669\\u06F0-\\u06F9]")
        private val LETTERS = mapOf('أ' to 'ا', 'إ' to 'ا', 'آ' to 'ا', 'ٱ' to 'ا', 'ى' to 'ي', 'ؤ' to 'و', 'ئ' to 'ي', 'ة' to 'ه')

        fun normalize(text: String): String {
            var t = AR_DIGITS.replace(text) { m -> (m.value[0].code and 0x0f).toChar().toString() }
            t = INVISIBLE.replace(t, "")
            t = DIACRITICS.replace(t, "")
            t = t.map { LETTERS[it] ?: it }.joinToString("")
            return t.lowercase()
        }

        fun hash(s: String): Int {
            var h = -0x7ee3623b // 0x811c9dc5
            for (ch in s) {
                h = h xor ch.code
                h = (h * 0x01000193)
            }
            return h and 0x7fffffff
        }

        fun load(json: String): InsightRuntime {
            val obj = JSONObject(json)
            val labels = mutableListOf<String>()
            val labelArray = obj.getJSONArray("labels")
            for (i in 0 until labelArray.length()) labels.add(labelArray.getString(i))

            val buckets = obj.getInt("buckets")
            val scaleArray = obj.getJSONArray("scales")
            val scales = DoubleArray(scaleArray.length()) { scaleArray.getDouble(it) }
            val biasArray = obj.getJSONArray("bias")
            val bias = DoubleArray(biasArray.length()) { biasArray.getDouble(it) }

            val weights = HashMap<Int, IntArray>()
            val rows = obj.getJSONArray("weights")
            for (i in 0 until rows.length()) {
                val row = rows.getJSONArray(i)
                val bucket = row.getInt(0)
                val qs = IntArray(labels.size) { row.getInt(it + 1) }
                weights[bucket] = qs
            }
            return InsightRuntime(labels, buckets, scales, bias, weights)
        }
    }

    fun featurize(text: String): HashMap<Int, Double> {
        val acc = HashMap<Int, Double>()
        val tokens = Regex("[\\p{L}\\p{N}]+").findAll(normalize(text)).map { it.value }
        for (w in tokens) {
            val b = hash("w:$w") % buckets
            acc[b] = (acc[b] ?: 0.0) + 1.0
            val padded = "#$w#"
            var i = 0
            while (i + 3 <= padded.length) {
                val g = hash("c:" + padded.substring(i, i + 3)) % buckets
                acc[g] = (acc[g] ?: 0.0) + 0.5
                i++
            }
        }
        var norm = 0.0
        for (v in acc.values) norm += v * v
        norm = if (norm > 0) Math.sqrt(norm) else 1.0
        val out = HashMap<Int, Double>()
        for ((b, v) in acc) out[b] = v / norm
        return out
    }

    fun classify(text: String): Map<String, Double> {
        val feats = featurize(text)
        val out = LinkedHashMap<String, Double>()
        for (li in labels.indices) {
            var z = bias[li] * scales[li]
            for ((b, v) in feats) {
                val row = weights[b] ?: continue
                z += row[li] * scales[li] * v
            }
            out[labels[li]] = Math.round((1.0 / (1.0 + Math.exp(-z))) * 10000.0) / 10000.0
        }
        return out
    }
}
