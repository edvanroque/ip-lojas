package br.com.iplojas

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.work.WorkManager

class MainActivity : AppCompatActivity() {

    private lateinit var cfg: Config
    private lateinit var status: TextView
    private lateinit var dados: TextView
    private lateinit var telaCadastro: View
    private lateinit var telaPronto: View
    private lateinit var telefone: EditText
    private lateinit var loja: EditText
    private var esperandoTeste = false

    // Atualização
    private var verificouVersao = false
    private var versaoEsperandoPermissao: Atualizador.Versao? = null
    private var janelaVersaoAberta = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        cfg = Config(this)

        telaCadastro = findViewById(R.id.telaCadastro)
        telaPronto = findViewById(R.id.telaPronto)
        telefone = findViewById(R.id.telefone)
        loja = findViewById(R.id.loja)
        status = findViewById(R.id.status)
        dados = findViewById(R.id.dados)

        findViewById<Button>(R.id.comecar).setOnClickListener { salvarCadastro() }

        val botaoEnviar = findViewById<Button>(R.id.enviar)
        botaoEnviar.setOnClickListener {
            esperandoTeste = true
            botaoEnviar.isEnabled = false
            botaoEnviar.text = "Enviando…"
            status.text = "Enviando… aguarde"
            Toast.makeText(this, "Enviando o IP…", Toast.LENGTH_SHORT).show()
            IpWorker.enviarAgora(this)
        }

        // Resultado do envio de teste: mostra uma mensagem assim que termina.
        WorkManager.getInstance(this).getWorkInfosForUniqueWorkLiveData(IpWorker.AGORA)
            .observe(this) { lista ->
                val info = lista.firstOrNull() ?: return@observe
                if (!esperandoTeste || !info.state.isFinished) return@observe
                esperandoTeste = false
                botaoEnviar.isEnabled = true
                botaoEnviar.text = "Enviar agora (teste)"
                atualizarStatus()
                val ok = info.outputData.getBoolean(IpWorker.CHAVE_OK, false)
                val msg = info.outputData.getString(IpWorker.CHAVE_MSG) ?: "Não foi possível enviar."
                AlertDialog.Builder(this)
                    .setTitle(if (ok) "✅ Enviado com sucesso" else "❌ Não foi enviado")
                    .setMessage(msg)
                    .setPositiveButton("OK", null)
                    .show()
            }

        findViewById<Button>(R.id.alterar).setOnClickListener {
            telefone.setText(cfg.telefoneFormatado)
            loja.setText(cfg.loja)
            mostrar(cadastro = true)
        }

        // Atualiza o status na tela quando um envio termina.
        WorkManager.getInstance(this).getWorkInfosByTagLiveData(IpWorker::class.java.name)
            .observe(this) { atualizarStatus() }

        // Garante que o agendamento existe (ex.: após atualizar o app).
        if (cfg.completa) IpWorker.agendarDiario(this)

        mostrar(cadastro = !cfg.cadastrado)

        // Quem já tinha o app (versões antigas): pede a permissão de notificação uma vez.
        if (cfg.cadastrado) pedirNotificacaoUmaVez(depois = {})
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(Atualizador.EXTRA_ATUALIZAR, false)) verificarVersao()
    }

    override fun onResume() {
        super.onResume()
        atualizarStatus()
        // Voltou das configurações depois de liberar "instalar apps desta fonte"
        val pendente = versaoEsperandoPermissao
        if (pendente != null && Atualizador.podeInstalar(this)) {
            versaoEsperandoPermissao = null
            instalar(pendente)
            return
        }
        if (cfg.cadastrado && !verificouVersao) verificarVersao()

        // Erro guardado pela versão 1.6 (instalador antigo): mostra uma vez para sabermos o motivo.
        val p = getSharedPreferences("config", MODE_PRIVATE)
        p.getString("erroAtualizacao", null)?.let { antigo ->
            p.edit().remove("erroAtualizacao").apply()
            erroAtualizacao("A tentativa anterior de atualizar falhou: $antigo")
        }
    }

    private fun salvarCadastro() {
        val tel = telefone.text.toString()
        val nome = loja.text.toString().trim()
        if (!Config.telefoneValido(tel)) {
            telefone.error = "Digite o telefone com DDD"
            return
        }
        if (nome.isEmpty()) {
            loja.error = "Digite o nome da loja"
            return
        }
        cfg.telefone = tel
        cfg.loja = nome
        if (!cfg.completa) {
            Toast.makeText(this, "App sem servidor configurado. Fale com o suporte.", Toast.LENGTH_LONG).show()
            return
        }
        IpWorker.agendarDiario(this)
        IpWorker.enviarAgora(this)
        mostrar(cadastro = false)
        // Primeiro a permissão de notificação (aviso de versão nova), depois a da bateria.
        pedirNotificacaoUmaVez(depois = { pedirIsencaoBateria() })
    }

    private fun mostrar(cadastro: Boolean) {
        telaCadastro.visibility = if (cadastro) View.VISIBLE else View.GONE
        telaPronto.visibility = if (cadastro) View.GONE else View.VISIBLE
        atualizarStatus()
    }

    private fun atualizarStatus() {
        dados.text = "Loja: ${cfg.loja}\nTelefone: ${cfg.telefoneFormatado}\nVersão do app: ${BuildConfig.VERSION_NAME}"
        status.text = "Último envio: ${cfg.ultimoStatus}"
    }

    // ---------- Atualização ----------

    private fun verificarVersao() {
        verificouVersao = true
        Thread {
            val v = Atualizador.versaoNova(this)
            runOnUiThread { if (v != null && !isFinishing && !janelaVersaoAberta) mostrarVersaoNova(v) }
        }.start()
    }

    private fun mostrarVersaoNova(v: Atualizador.Versao) {
        janelaVersaoAberta = true
        AlertDialog.Builder(this)
            .setTitle("Nova versão disponível")
            .setMessage("Versão ${v.nome} do IP Lojas. Toque em Atualizar para instalar. O cadastro continua.")
            .setNegativeButton("Depois", null)
            .setPositiveButton("Atualizar") { _, _ -> iniciarAtualizacao(v) }
            .setOnDismissListener { janelaVersaoAberta = false }
            .show()
    }

    private fun iniciarAtualizacao(v: Atualizador.Versao) {
        if (Atualizador.podeInstalar(this)) { instalar(v); return }
        // 1ª vez: o Android precisa liberar "instalar apps desta fonte" para o próprio IP Lojas.
        AlertDialog.Builder(this)
            .setTitle("Falta uma permissão")
            .setMessage("Na próxima tela, ligue \"Permitir desta fonte\" e depois volte. A atualização continua sozinha.")
            .setPositiveButton("Abrir") { _, _ ->
                versaoEsperandoPermissao = v
                try {
                    startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
                } catch (_: Exception) {
                    versaoEsperandoPermissao = null
                    Toast.makeText(this, "Não consegui abrir as configurações.", Toast.LENGTH_LONG).show()
                }
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun instalar(v: Atualizador.Versao) {
        // Janela com barra de progresso + porcentagem
        val dp = resources.displayMetrics.density
        val texto = TextView(this).apply { text = "Baixando a versão ${v.nome}…"; textSize = 15f }
        val barra = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100; progress = 0; isIndeterminate = true
        }
        val pctTexto = TextView(this).apply { text = "aguarde…"; textSize = 13f; gravity = Gravity.END }
        val caixa = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((24 * dp).toInt(), (12 * dp).toInt(), (24 * dp).toInt(), (4 * dp).toInt())
            addView(texto)
            addView(barra, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (24 * dp).toInt())
                .apply { topMargin = (16 * dp).toInt() })
            addView(pctTexto)
        }
        val aguarde = AlertDialog.Builder(this)
            .setTitle("Atualizando")
            .setView(caixa)
            .setCancelable(false)
            .show()
        Thread {
            try {
                val arquivo = Atualizador.baixar(this, v) { pct ->
                    runOnUiThread {
                        if (pct >= 0) {
                            barra.isIndeterminate = false
                            barra.progress = pct
                            pctTexto.text = "$pct%"
                        }
                    }
                }
                runOnUiThread {
                    aguarde.dismiss()
                    try {
                        // Tela padrão do Android: "Deseja atualizar este app?" -> Atualizar
                        Atualizador.abrirInstalador(this, arquivo)
                    } catch (e: Exception) {
                        erroAtualizacao("Não consegui abrir o instalador do Android: ${e.message}")
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    aguarde.dismiss()
                    erroAtualizacao("Não foi possível baixar a versão ${v.nome}: ${e.message}\n\nConfira o Wi-Fi e tente de novo.")
                }
            }
        }.start()
    }

    private fun erroAtualizacao(msg: String) {
        if (isFinishing) return
        AlertDialog.Builder(this)
            .setTitle("❌ Não foi possível atualizar")
            .setMessage(msg)
            .setPositiveButton("OK", null)
            .show()
    }

    // ---------- Permissões ----------

    private var depoisDaNotificacao: (() -> Unit)? = null

    /** Android 13+: pede para mostrar notificações (aviso de versão nova). Só pergunta uma vez. */
    private fun pedirNotificacaoUmaVez(depois: () -> Unit) {
        val p = getSharedPreferences("config", MODE_PRIVATE)
        if (Build.VERSION.SDK_INT < 33 || Atualizador.podeNotificar(this) || p.getBoolean("pediuNotificacao", false)) {
            depois(); return
        }
        p.edit().putBoolean("pediuNotificacao", true).apply()
        depoisDaNotificacao = depois
        ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 10)
    }

    @Deprecated("API antiga, suficiente aqui")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        @Suppress("DEPRECATION")
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 10) {
            val f = depoisDaNotificacao
            depoisDaNotificacao = null
            f?.invoke()
        }
    }

    /** Evita que a economia de bateria impeça o envio diário. */
    @SuppressLint("BatteryLife")
    private fun pedirIsencaoBateria() {
        val pm = getSystemService(POWER_SERVICE) as PowerManager
        if (!pm.isIgnoringBatteryOptimizations(packageName)) {
            try {
                startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
            } catch (_: Exception) { }
        }
    }
}
