package com.hyperlocalise.ota

import java.io.File
import java.io.IOException
import java.security.MessageDigest

/** Keeps the last release between app starts. Calls come from one thread at a time per key. */
internal interface OtaStorage {
    fun read(key: String): String?
    fun write(key: String, value: String)
    fun remove(key: String)
}

/** One file per key. A full or unreadable disk must not break translations, so errors are ignored. */
internal class FileStorage(private val directory: File) : OtaStorage {
    override fun read(key: String): String? = try {
        fileFor(key).takeIf { it.isFile }?.readText()
    } catch (_: IOException) {
        null
    }

    override fun write(key: String, value: String) {
        try {
            directory.mkdirs()
            // Renamed into place, so a killed app never leaves half a file.
            val partial = File.createTempFile("partial", null, directory)
            partial.writeText(value)
            if (!partial.renameTo(fileFor(key))) partial.delete()
        } catch (_: IOException) {
        }
    }

    override fun remove(key: String) {
        fileFor(key).delete()
    }

    private fun fileFor(key: String): File {
        val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray())
        return File(directory, digest.joinToString("") { "%02x".format(it.toInt() and 0xff) })
    }
}
