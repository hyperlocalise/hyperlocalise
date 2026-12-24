package com.hyperlocalise.ota

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class OtaStorageTest {
    @get:Rule
    val folder = TemporaryFolder()

    @Test
    fun `keeps text between app starts`() {
        val directory = File(folder.root, "ota")
        FileStorage(directory).write("key/with:signs", "çà")
        FileStorage(directory).write("key/with:signs", "là")
        assertEquals("là", FileStorage(directory).read("key/with:signs"))
        assertEquals(1, directory.list()!!.size)
        FileStorage(directory).remove("key/with:signs")
        assertNull(FileStorage(directory).read("key/with:signs"))
    }

    @Test
    fun `an unusable folder means nothing is kept`() {
        val storage = FileStorage(folder.newFile())
        storage.write("key", "value")
        assertNull(storage.read("key"))
    }
}
