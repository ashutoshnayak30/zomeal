import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.gms.google-services")
}
val localProperties = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use(::load)
}
val localAdminConfig = rootProject.file("admin/config.js").takeIf { it.exists() }?.readText().orEmpty()
fun adminConfigValue(name: String): String = Regex("$name\\s*:\\s*['\"]([^'\"]+)['\"]").find(localAdminConfig)?.groupValues?.get(1).orEmpty()
val supabaseUrl = localProperties.getProperty("SUPABASE_URL")?.takeIf(String::isNotBlank) ?: adminConfigValue("supabaseUrl")
val supabaseAnonKey = localProperties.getProperty("SUPABASE_ANON_KEY")?.takeIf(String::isNotBlank) ?: adminConfigValue("supabaseAnonKey")
val uploadProperties = Properties().apply {
    val path = System.getenv("ZOMEAL_SIGNING_PROPERTIES")
    if (!path.isNullOrBlank()) file(path).inputStream().use(::load)
}
android {
    signingConfigs {
        if (uploadProperties.isNotEmpty()) create("upload") {
            storeFile = file(uploadProperties.getProperty("customer.storeFile"))
            storePassword = uploadProperties.getProperty("customer.storePassword")
            keyAlias = uploadProperties.getProperty("customer.keyAlias")
            keyPassword = uploadProperties.getProperty("customer.keyPassword")
        }
    }
    namespace = "com.zomeal.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.zomeal.app"
        minSdk = 24
        targetSdk = 36
        versionCode = 14
        versionName = "1.0.14"
        buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"$supabaseAnonKey\"")
        buildConfigField("boolean", "DEVELOPMENT_AUTH", "false")
    }

    buildTypes {
        debug { buildConfigField("boolean", "DEVELOPMENT_AUTH", "true") }
        release {
            buildConfigField("boolean", "DEVELOPMENT_AUTH", "false")
            if (uploadProperties.isNotEmpty()) signingConfig = signingConfigs.getByName("upload")
        }
    }

    buildFeatures { compose = true; buildConfig = true }

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
    testImplementation("junit:junit:4.13.2")
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    androidTestImplementation(composeBom)
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("com.google.android.gms:play-services-auth-api-phone:18.2.0")
    implementation(platform("com.google.firebase:firebase-bom:34.18.0"))
    implementation("com.google.firebase:firebase-messaging")
    implementation("com.razorpay:checkout:1.6.40")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
