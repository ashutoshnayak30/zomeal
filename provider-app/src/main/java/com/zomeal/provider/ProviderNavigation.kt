package com.zomeal.provider

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

@Composable
internal fun ProviderNavigation(selected: String, onDashboard: () -> Unit, onOrders: () -> Unit, onEarnings: () -> Unit, onCosts: () -> Unit) {
    val tabs = listOf("Dashboard", "Orders", "Earnings", "Kitchen Costs")
    val icons = listOf(if (selected == "Dashboard") Icons.Filled.Home else Icons.Outlined.Home,
        Icons.Outlined.ReceiptLong, Icons.Outlined.AccountBalanceWallet, Icons.Outlined.Calculate)
    val actions = listOf(onDashboard, onOrders, onEarnings, onCosts)
    Row(
        Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 14.dp, vertical = 8.dp)
            .background(Color(0xFF004A34), CircleShape).padding(5.dp).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        tabs.forEachIndexed { index, tab ->
            val active = selected == tab
            Box(
                Modifier.weight(1f).height(48.dp).clip(CircleShape)
                    .background(if (active) Color(0xFF107653) else Color.Transparent)
                    .selectable(active, role = Role.Tab, onClick = actions[index]),
                contentAlignment = Alignment.Center
            ) {
                Icon(icons[index], if (index == 0) "Home" else tab, Modifier.size(26.dp), tint = Color.White)
            }
        }
    }
}
