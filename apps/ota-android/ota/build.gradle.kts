import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.dsl.KotlinVersion

plugins {
    id("com.android.library")
    id("com.vanniktech.maven.publish")
}

android {
    namespace = "com.hyperlocalise.ota"
    compileSdk = 36

    defaultConfig {
        minSdk = 24
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    testOptions.unitTests {
        all { it.systemProperty("vectors", rootDir.resolve("../ota-js/test-vectors").path) }
    }
}

kotlin {
    explicitApi()
    // Apps on an older Kotlin must be able to read the library.
    coreLibrariesVersion = "2.2.21"
    compilerOptions {
        jvmTarget = JvmTarget.JVM_11
        languageVersion = KotlinVersion.KOTLIN_2_2
        apiVersion = KotlinVersion.KOTLIN_2_2
        allWarningsAsErrors = true
    }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    // Android has these two built in.
    testImplementation("org.json:json:20250517")
    testImplementation("net.sf.kxml:kxml2:2.3.0")
}

mavenPublishing {
    publishToMavenCentral()
    if (providers.environmentVariable("ORG_GRADLE_PROJECT_signingInMemoryKey").isPresent) signAllPublications()

    pom {
        name = "Hyperlocalise OTA for Android"
        description = "Shows new translations in an Android app without an app update."
        url = "https://hyperlocalise.com"
        licenses {
            license {
                name = "MIT License"
                url = "https://opensource.org/license/mit"
            }
        }
        developers {
            developer {
                id = "hyperlocalise"
                name = "Hyperlocalise"
            }
        }
        scm {
            url = "https://github.com/hyperlocalise/hyperlocalise"
            connection = "scm:git:https://github.com/hyperlocalise/hyperlocalise.git"
        }
    }
}
