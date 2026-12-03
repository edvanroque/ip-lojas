import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// URL e token do servidor (Apps Script) embutidos no APK.
// Ficam em servidor.properties na raiz do projeto (fora do Git; modelo em servidor.properties.example).
// No GitHub Actions podem vir das variáveis SERVIDOR_URL e SERVIDOR_TOKEN.
val servidor = Properties().apply {
    val f = rootProject.file("servidor.properties")
    if (f.exists()) f.reader(Charsets.UTF_8).use { load(it) }
}
fun servidorValor(chave: String): String =
    (servidor.getProperty(chave) ?: System.getenv("SERVIDOR_$chave") ?: "").trim()
fun paraKotlin(s: String): String = "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("$", "\\$") + "\""

// Chave de assinatura própria (pasta assinatura/, fora do Git). Sem ela o APK de release não é gerado:
// um APK assinado com outra chave não atualiza o app já instalado nas lojas.
val assinatura = Properties().apply {
    val f = rootProject.file("assinatura/assinatura.properties")
    if (f.exists()) f.reader(Charsets.UTF_8).use { load(it) }
}
val temAssinatura = assinatura.getProperty("ARQUIVO") != null

android {
    namespace = "br.com.iplojas"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.com.iplojas"
        minSdk = 26
        targetSdk = 35
        versionCode = 11
        versionName = "2.0"
        buildConfigField("String", "SERVIDOR_URL", paraKotlin(servidorValor("URL")))
        buildConfigField("String", "SERVIDOR_TOKEN", paraKotlin(servidorValor("TOKEN")))
    }

    signingConfigs {
        if (temAssinatura) {
            create("propria") {
                storeFile = rootProject.file("assinatura/" + assinatura.getProperty("ARQUIVO"))
                storePassword = assinatura.getProperty("SENHA")
                keyAlias = assinatura.getProperty("ALIAS")
                keyPassword = assinatura.getProperty("SENHA")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (temAssinatura) signingConfig = signingConfigs.getByName("propria")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { buildConfig = true }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
}
