package app.rackmark.gym

import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** Pantalla explicativa obligatoria de privacidad requerida por Health Connect. */
class PrivacyRationaleActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        val pad = (24 * resources.displayMetrics.density).toInt()
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#0A0D0E"))
            isFillViewport = true
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            gravity = Gravity.TOP
        }

        val title = TextView(this).apply {
            text = "Privacidad y uso de datos en RackMark"
            textSize = 20f
            setTextColor(Color.WHITE)
        }
        val body = TextView(this).apply {
            text = "\nRackMark lee en modo solo lectura tus pasos, sueño, frecuencia cardíaca y pulsaciones en reposo, medidas corporales y sesiones de cardio desde Health Connect para mostrarlos en tus gráficas de progreso.\n\nTus datos se guardan localmente en tu dispositivo y, si inicias sesión voluntariamente, se sincronizan únicamente en tu cuenta privada de Firebase. Nunca se venden ni se comparten con terceros."
            textSize = 15f
            setTextColor(Color.parseColor("#CBD5E1"))
        }
        val closeBtn = Button(this).apply {
            text = "Entendido"
            setBackgroundColor(Color.parseColor("#2DD4BF"))
            setTextColor(Color.parseColor("#0A0D0E"))
            setOnClickListener { finish() }
        }

        val btnParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = pad }

        root.addView(title)
        root.addView(body)
        root.addView(closeBtn, btnParams)
        scroll.addView(root)
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(scroll)
    }
}
