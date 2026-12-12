package at.mannersdorf.ask.auszahlung.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.util.Base64
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Erzeugt den Stempel "Betrag überwiesen @ <Datum>" als transparentes PNG (Base64).
 * Er wird wie eine Unterschrift weiterverarbeitet (Speichern, PDF, Verträge/Bestätigungen).
 */
fun erzeugeUeberweisungsStempelBase64(datum: String): String {
    val text = "Betrag überwiesen @ $datum"
    val breite = 1000
    val hoehe = 240
    val farbe = 0xFF1A3C8C.toInt()
    val bitmap = Bitmap.createBitmap(breite, hoehe, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)

    val rand = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = farbe
        style = Paint.Style.STROKE
        strokeWidth = 10f
    }
    canvas.drawRoundRect(RectF(10f, 10f, breite - 10f, hoehe - 10f), 28f, 28f, rand)

    val schrift = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = farbe
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        textAlign = Paint.Align.CENTER
        textSize = 100f
    }
    // Text auf die Breite (mit Innenabstand) einpassen
    val verfuegbar = breite - 100f
    val gemessen = schrift.measureText(text)
    if (gemessen > verfuegbar) schrift.textSize = schrift.textSize * verfuegbar / gemessen
    val grundlinie = hoehe / 2f - (schrift.descent() + schrift.ascent()) / 2f
    canvas.drawText(text, breite / 2f, grundlinie, schrift)

    val out = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
}

/**
 * Alternative zur Unterschrift bei "Betrag erhalten": Datum wählen und den festen
 * Stempel "Betrag überwiesen @ <Datum>" setzen. Das Ergebnis ersetzt die Unterschrift.
 */
@Composable
fun UeberweisungsStempelOption(onStempel: (base64Png: String) -> Unit, modifier: Modifier = Modifier) {
    val heute = remember { SimpleDateFormat("dd.MM.yyyy", Locale.GERMANY).format(Date()) }
    var datum by remember { mutableStateOf(heute) }

    Column(modifier.fillMaxWidth().padding(top = 12.dp)) {
        Text("oder stattdessen:", style = MaterialTheme.typography.labelLarge)
        Spacer(Modifier.height(4.dp))
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            DatumsFeld(
                label = "Überweisungsdatum",
                wert = datum,
                aenderbar = true,
                onWertGeaendert = { datum = it },
                modifier = Modifier.weight(1f)
            )
            Button(onClick = { onStempel(erzeugeUeberweisungsStempelBase64(datum)) }) {
                Text("Stempel setzen")
            }
        }
    }
}
