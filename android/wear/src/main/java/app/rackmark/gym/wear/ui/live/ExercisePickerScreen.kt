package app.rackmark.gym.wear.ui.live

import android.app.RemoteInput
import android.os.Bundle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items as tlcItems
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import androidx.wear.input.RemoteInputIntentHelper
import app.rackmark.gym.wear.data.CatalogEntry
import app.rackmark.gym.wear.live.LiveWorkoutEngine
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private const val KEY_SEARCH_INPUT = "exercise_search_query"
private val PickerCardShape = RoundedCornerShape(14.dp)
private val ChipShape = RoundedCornerShape(50)
private val CardBorder = BorderStroke(1.dp, PolarColors.Border)
private val PickerPadding = PaddingValues(top = 42.dp, bottom = 50.dp, start = 16.dp, end = 16.dp)

/** Selector de ejercicios reutilizable para `Swap`, `Añadir` y `Entreno libre` (voz + músculos + recientes). */
@Composable
fun ExercisePickerScreen(
    title: String,
    catalog: List<CatalogEntry>,
    onSelect: (CatalogEntry) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    var selectedMuscle by remember { mutableStateOf<String?>(null) }
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()

    val voiceLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val bundle: Bundle? = result.data?.let { RemoteInput.getResultsFromIntent(it) }
        val text = bundle?.getCharSequence(KEY_SEARCH_INPUT)?.toString()?.trim()
        if (text != null) {
            query = text
            selectedMuscle = null
        }
    }

    val muscles = remember(catalog) {
        catalog.mapNotNull { it.muscle.takeIf { m -> m.isNotBlank() } }
            .distinct()
            .sorted()
            .take(8)
    }

    val filtered = remember(catalog, query, selectedMuscle) {
        val normQuery = PolarFormat.normalizeSearch(query)
        catalog
            .filter { entry ->
                val muscleMatch = selectedMuscle == null || entry.muscle == selectedMuscle
                val queryMatch = normQuery.isBlank() ||
                    PolarFormat.normalizeSearch(entry.name).contains(normQuery) ||
                    PolarFormat.normalizeSearch(entry.muscle).contains(normQuery)
                muscleMatch && queryMatch
            }
            .sortedWith(
                compareByDescending<CatalogEntry> { it.recentScore }
                    .thenBy { PolarFormat.normalizeSearch(it.name) },
            )
            .take(40)
    }

    ScreenScaffold(
        scrollState = listState,
        contentPadding = PickerPadding,
    ) { contentPadding ->
        TransformingLazyColumn(
            state = listState,
            contentPadding = contentPadding,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background),
        ) {
            item(key = "header") {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = PolarColors.Ink,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                )
            }

            item(key = "search-btn") {
                Button(
                    onClick = {
                        val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
                        val remoteInput = RemoteInput.Builder(KEY_SEARCH_INPUT)
                            .setLabel("Buscar ejercicio")
                            .build()
                        RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(remoteInput))
                        RemoteInputIntentHelper.putTitleExtra(intent, title)
                        runCatching { voiceLauncher.launch(intent) }
                    },
                    transformation = SurfaceTransformation(transformationSpec),
                    border = BorderStroke(1.dp, PolarColors.Accent.copy(alpha = 0.6f)),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Surface,
                        contentColor = PolarColors.Ink,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(40.dp)
                        .transformedHeight(this, transformationSpec),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(
                            imageVector = PolarIcons.Search,
                            contentDescription = null,
                            tint = PolarColors.Accent,
                            modifier = Modifier.size(15.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = query.ifBlank { "Buscar por voz" },
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = if (query.isBlank()) PolarColors.Accent else PolarColors.Ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            if (query.isNotBlank()) {
                item(key = "clear-query") {
                    Text(
                        text = "Limpiar búsqueda",
                        style = MaterialTheme.typography.bodySmall,
                        color = PolarColors.Accent,
                        textAlign = TextAlign.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { query = "" }
                            .padding(vertical = 2.dp),
                    )
                }
            }

            if (muscles.isNotEmpty() && query.isBlank()) {
                item(key = "muscle-chips") {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .transformedHeight(this, transformationSpec),
                    ) {
                        item(key = "all") {
                            FilterChip(
                                label = "Todos",
                                selected = selectedMuscle == null,
                                onClick = { selectedMuscle = null },
                            )
                        }
                        items(muscles, key = { it }) { muscle ->
                            FilterChip(
                                label = muscle,
                                selected = selectedMuscle == muscle,
                                onClick = { selectedMuscle = if (selectedMuscle == muscle) null else muscle },
                            )
                        }
                    }
                }
            }

            if (filtered.isEmpty() && query.isNotBlank()) {
                item(key = "create-custom") {
                    Button(
                        onClick = {
                            onSelect(
                                CatalogEntry(
                                    name = query.trim(),
                                    muscle = selectedMuscle ?: "Otro",
                                    weightStep = LiveWorkoutEngine.DEFAULT_WEIGHT_STEP,
                                    unilateral = false,
                                    tracking = "reps",
                                    lastSets = emptyList(),
                                    recentScore = 0,
                                ),
                            )
                        },
                        transformation = SurfaceTransformation(transformationSpec),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = PolarColors.Accent,
                            contentColor = PolarColors.OnAccent,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .transformedHeight(this, transformationSpec),
                    ) {
                        Text(
                            text = "Añadir \"$query\"",
                            style = MaterialTheme.typography.labelLarge,
                            color = PolarColors.OnAccent,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            } else {
                tlcItems(filtered, key = { "${it.name}-${it.muscle}" }) { entry ->
                    val subtitle = remember(entry) {
                        val lastW = entry.lastSets.maxOfOrNull { it.w }?.takeIf { it > 0.0 }
                        if (lastW != null) "${entry.muscle} · últ. ${PolarFormat.kgCompact(lastW)}" else entry.muscle
                    }
                    Button(
                        onClick = { onSelect(entry) },
                        transformation = SurfaceTransformation(transformationSpec),
                        border = CardBorder,
                        shape = PickerCardShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = PolarColors.Surface,
                            contentColor = PolarColors.Ink,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .transformedHeight(this, transformationSpec),
                    ) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            Text(
                                text = entry.name,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = PolarColors.Ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = subtitle,
                                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                                color = PolarColors.InkMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilterChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(ChipShape)
            .background(if (selected) PolarColors.Accent else PolarColors.Surface)
            .border(1.dp, if (selected) PolarColors.Accent else PolarColors.Border, ChipShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 5.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
            color = if (selected) PolarColors.OnAccent else PolarColors.InkMuted,
            maxLines = 1,
        )
    }
}
