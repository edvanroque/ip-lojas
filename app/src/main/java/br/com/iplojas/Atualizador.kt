package br.com.iplojas

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import androidx.core.content.FileProvider
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Atualização do app (fora da Play Store).
 * - O servidor (Apps Script, GET ?acao=versao) diz qual é a versão atual e onde baixar o APK.
 * - Ao abrir o app: janela "Nova versão disponível". Em segundo plano (envios das 9h/15h): notificação.
 * - Atualizar = baixa o APK e abre a tela de instalação padrão do Android; a pessoa confirma.
 */
object Atualizador {

    class Versao(val codigo: Int, val nome: String, val url: String)

    private const val CANAL = "atualizacao"
    private const val ID_NOTIFICACAO = 2001
    const val EXTRA_ATUALIZAR = "atualizar"

    /** Pergunta ao servidor qual é a versão atual. Devolve null se não houver versão nova (ou se falhar). */
    fun versaoNova(context: Context): Versao? {
        val base = Config(context).url
        if (!base.startsWith("https://")) return null
        return try {
            val txt = baixarTexto("$base?acao=versao")
            val j = JSONObject(txt)
            val v = Versao(j.optInt("codigo", 0), j.optString("nome", ""), j.optString("url", ""))
            if (v.codigo > BuildConfig.VERSION_CODE && v.url.startsWith("https://")) v else null
        } catch (_: Exception) {
            null
        }
    }

    /** Em segundo plano: avisa com uma notificação (no máximo uma vez por dia para a mesma versão). */
    fun avisarSeHouver(context: Context) {
        val v = versaoNova(context) ?: return
        val p = context.getSharedPreferences("config", Context.MODE_PRIVATE)
        val hoje = SimpleDateFormat("yyyyMMdd", Locale.US).format(Date())
        val chave = "${v.codigo}-$hoje"
        if (p.getString("ultimoAvisoVersao", "") == chave) return
        if (!podeNotificar(context)) return

        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CANAL, "Atualizações do app", NotificationManager.IMPORTANCE_DEFAULT)
        )
        val abrir = Intent(context, MainActivity::class.java)
            .putExtra(EXTRA_ATUALIZAR, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pi = PendingIntent.getActivity(
            context, 0, abrir, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(context, CANAL)
            .setSmallIcon(R.drawable.ic_stat_atualizar)
            .setContentTitle("IP Lojas: nova versão disponível")
            .setContentText("Versão ${v.nome}. Toque para atualizar.")
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(ID_NOTIFICACAO, n)
            p.edit().putString("ultimoAvisoVersao", chave).apply()
        } catch (_: SecurityException) { }
    }

    fun podeNotificar(context: Context): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED

    /** O Android deixa este app instalar atualizações? (permissão "instalar apps desta fonte") */
    fun podeInstalar(context: Context): Boolean = context.packageManager.canRequestPackageInstalls()

    /**
     * Baixa o APK para a pasta interna do app (roda fora da tela, numa thread).
     * [progresso] recebe 0..100 (ou -1 se o tamanho não for conhecido). Erro = exceção com a mensagem.
     */
    fun baixar(context: Context, v: Versao, progresso: (Int) -> Unit): File {
        val pasta = File(context.cacheDir, "atualizacao").apply { mkdirs() }
        pasta.listFiles()?.forEach { it.delete() }
        val arquivo = File(pasta, "ip-lojas-${v.codigo}.apk")
        baixarArquivo(v.url, arquivo, progresso)
        if (arquivo.length() < 100_000) throw RuntimeException("o arquivo baixado está incompleto (${arquivo.length()} bytes)")
        return arquivo
    }

    /**
     * Abre a tela de instalação padrão do Android ("Deseja atualizar este app?") para o APK baixado.
     * Tem de ser chamado pela tela do app (Activity), que está na frente.
     */
    fun abrirInstalador(activity: android.app.Activity, arquivo: File) {
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.arquivos", arquivo)
        @Suppress("DEPRECATION")
        val i = Intent(Intent.ACTION_INSTALL_PACKAGE)
            .setData(uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            .putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true)
            .putExtra(Intent.EXTRA_RETURN_RESULT, false)
        try {
            activity.startActivity(i)
        } catch (_: Exception) {
            // Reserva: alguns aparelhos só respondem ao VIEW com o tipo do APK
            activity.startActivity(
                Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            )
        }
    }

    private fun baixarTexto(url: String): String {
        val c = (URL(url).openConnection() as HttpURLConnection).apply { connectTimeout = 15_000; readTimeout = 20_000 }
        try {
            if (c.responseCode !in 200..299) throw RuntimeException("HTTP ${c.responseCode}")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally { c.disconnect() }
    }

    /** Baixa seguindo redirecionamentos (o Google Drive redireciona para outro endereço). */
    private fun baixarArquivo(url: String, destino: File, progresso: (Int) -> Unit) {
        var atual = url
        repeat(6) {
            val c = (URL(atual).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000; readTimeout = 60_000; instanceFollowRedirects = false
            }
            try {
                when (val code = c.responseCode) {
                    in 300..399 -> { atual = URL(URL(atual), c.getHeaderField("Location")).toString(); return@repeat }
                    in 200..299 -> {
                        val tipo = c.contentType ?: ""
                        if (tipo.startsWith("text/html")) throw RuntimeException("o link do arquivo não está liberado para download")
                        val total = c.contentLengthLong
                        var lido = 0L
                        var ultimo = -2
                        c.inputStream.use { inp ->
                            destino.outputStream().use { out ->
                                val buf = ByteArray(32 * 1024)
                                while (true) {
                                    val n = inp.read(buf)
                                    if (n < 0) break
                                    out.write(buf, 0, n)
                                    lido += n
                                    val pct = if (total > 0) (lido * 100 / total).toInt() else -1
                                    if (pct != ultimo) { ultimo = pct; progresso(pct) }
                                }
                            }
                        }
                        if (total > 0 && lido < total) throw RuntimeException("download interrompido ($lido de $total bytes)")
                        return
                    }
                    else -> throw RuntimeException("HTTP $code")
                }
            } finally { c.disconnect() }
        }
        throw RuntimeException("redirecionamentos demais")
    }
}
