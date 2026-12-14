package app.rackmark.gym

import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/** Pantalla explicativa obligatoria de privacidad requerida por Health Connect. */
class PrivacyRationaleActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val pad = (24 * resources.displayMetrics.density).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0A0D0E"))
            setPadding(pad, pad * 2, pad, pad)
            gravity = Gravity.TOP
        }

        val title = TextView(this).apply {
            text = "Privacidad y uso de datos en RackMark"
            textSize = 20f
            setTextColor(Color.WHITE)
        }
        val body = TextView(this).apply {
            text = "\nRackMark lee en modo solo lectura tus pasos, sueño, frecuencia cardíaca, HRV, medidas corporales y sesiones de cardio desde Health Connect para mostrarlos en tus gráficas de progreso.\n\nTus datos se guardan localmente en tu dispositivo y, si inicias sesión voluntariamente, se sincronizan únicamente en tu cuenta privada de Firebase. Nunca se venden ni se comparten con terceros."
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
        setContentView(root)
    }
}
