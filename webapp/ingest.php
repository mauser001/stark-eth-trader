<?php
// receives compact trade/balance updates from the trader (src/webReport.ts / src/generateWebStats.ts)
// and persists them into small, bounded json files. Never recomputes anything - Node is the source
// of truth for all aggregation logic.

require __DIR__ . '/lib.php';
$config = load_config();

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    fail(405, 'method not allowed');
}

$secret = $_SERVER['HTTP_X_REPORT_SECRET'] ?? '';
if (!hash_equals($config['ingestSecret'], $secret)) {
    fail(401, 'unauthorized');
}

// 2 MB is generous for a one-off historic seed; normal per-trade updates are a few hundred bytes
$raw = file_get_contents('php://input', false, null, 0, 2 * 1024 * 1024);
$body = json_decode($raw ?: '', true);
if (!is_array($body)) {
    fail(400, 'invalid json body');
}

$dataDir = $config['dataDir'];
const MAX_TRADES = 100;
const MAX_BALANCE_POINTS = 5000; // ~13 years of daily points

function validate_trade($t): bool {
    if (!is_array($t)) return false;
    if (!is_hash_string($t['hash'] ?? null)) return false;
    if (!is_timestamp($t['timestamp'] ?? null)) return false;
    if (!is_sell_string($t['sell'] ?? null)) return false;
    if (!is_wei_string($t['sellAmount'] ?? null)) return false;
    if (!is_wei_string($t['buyAmount'] ?? null)) return false;
    if (isset($t['actualFees']) && !is_wei_string($t['actualFees'])) return false;
    if (isset($t['netEth']) && !is_wei_string($t['netEth'])) return false;
    if (!is_status_string($t['status'] ?? null)) return false;
    if (isset($t['fromTimestamp']) && !is_timestamp($t['fromTimestamp'])) return false;
    if (isset($t['toTimestamp']) && !is_timestamp($t['toTimestamp'])) return false;
    if (isset($t['tradeCount']) && !is_int($t['tradeCount'])) return false;
    foreach (['fallingKnifeCounter', 'matchedFallingKnifeCounter'] as $key) {
        if (isset($t[$key]) && (!is_int($t[$key]) || $t[$key] < 1)) return false;
    }
    if (isset($t['trendGapAdjustments'])) {
        if (!is_array($t['trendGapAdjustments'])) return false;
        foreach ($t['trendGapAdjustments'] as $adjustment) {
            if (!is_array($adjustment)) return false;
            foreach (['referenceRatio', 'hourlyVolatility', 'multiplier', 'logMove'] as $key) {
                if (!isset($adjustment[$key]) || (!is_int($adjustment[$key]) && !is_float($adjustment[$key])) || !is_finite($adjustment[$key])) return false;
            }
            if ($adjustment['referenceRatio'] <= 0 || $adjustment['hourlyVolatility'] < 0 || $adjustment['multiplier'] <= 1) return false;
            if (!is_int($adjustment['openingGapBeforePermille'] ?? null) || !is_int($adjustment['openingGapAfterPermille'] ?? null)
                || $adjustment['openingGapBeforePermille'] < 1 || $adjustment['openingGapAfterPermille'] <= $adjustment['openingGapBeforePermille']) return false;
        }
    }
    return true;
}

function validate_balance_point($b): bool {
    return is_array($b) && is_date_string($b['date'] ?? null) && is_wei_string($b['eth'] ?? null) && is_wei_string($b['strk'] ?? null);
}

function validate_current($c): bool {
    return is_array($c) && is_wei_string($c['eth'] ?? null) && is_wei_string($c['strk'] ?? null)
        && is_timestamp($c['timestamp'] ?? null) && is_hash_string($c['hash'] ?? null);
}

function validate_daily_entry($d): bool {
    return is_array($d) && is_date_string($d['date'] ?? null) && is_wei_string($d['netEth'] ?? null) && is_int($d['tradeCount'] ?? null);
}

function validate_open_trades($o): bool {
    if (!is_array($o) || !is_int($o['count'] ?? null) || $o['count'] < 0 || !array_key_exists('latestTimestamp', $o)) return false;
    return $o['latestTimestamp'] === null || ($o['count'] > 0 && is_timestamp($o['latestTimestamp']));
}

function validate_turning_point($p): bool {
    return is_array($p) && is_date_string($p['date'] ?? null) && is_direction_string($p['direction'] ?? null)
        && (!isset($p['diffEth']) || is_wei_string($p['diffEth']))
        && (!isset($p['diffStrk']) || is_wei_string($p['diffStrk']));
}

function validate_progress($p): bool {
    if (!is_array($p) || !is_array($p['points'] ?? null)) return false;
    if (isset($p['ethPerStrk']) && !is_wei_string($p['ethPerStrk'])) return false;
    foreach ($p['points'] as $pt) {
        if (!is_array($pt) || !is_date_string($pt['date'] ?? null) || !is_wei_string($pt['eth'] ?? null) || !is_wei_string($pt['strk'] ?? null)) return false;
    }
    return true;
}

// -----------------------------------------------------------------------
// full replace: used once for the initial historic seed (and re-seeds)
// -----------------------------------------------------------------------
if (isset($body['seed'])) {
    $seed = $body['seed'];
    if (!is_array($seed)) fail(400, 'invalid seed');

    if (!validate_current($seed['current'] ?? null)) fail(400, 'invalid seed.current');
    foreach ($seed['balances'] ?? [] as $b) if (!validate_balance_point($b)) fail(400, 'invalid seed.balances entry');
    foreach ($seed['trades'] ?? [] as $t) if (!validate_trade($t)) fail(400, 'invalid seed.trades entry');
    foreach ($seed['dailyMatched'] ?? [] as $d) if (!validate_daily_entry($d)) fail(400, 'invalid seed.dailyMatched entry');
    foreach ($seed['turningPoints'] ?? [] as $p) if (!validate_turning_point($p)) fail(400, 'invalid seed.turningPoints entry');
    if (isset($seed['progress']) && !validate_progress($seed['progress'])) fail(400, 'invalid seed.progress');
    if (isset($seed['nextOpen']) && (!validate_trade($seed['nextOpen']) || $seed['nextOpen']['status'] !== 'open')) fail(400, 'invalid seed.nextOpen');
    if (isset($seed['openTrades']) && !validate_open_trades($seed['openTrades'])) fail(400, 'invalid seed.openTrades');

    $balances = array_slice($seed['balances'] ?? [], -MAX_BALANCE_POINTS);
    $trades = array_slice($seed['trades'] ?? [], -MAX_TRADES);

    write_json_file_atomic("$dataDir/current.json", $seed['current']);
    write_json_file_atomic("$dataDir/balances.json", $balances);
    write_json_file_atomic("$dataDir/trades.json", $trades);
    write_json_file_atomic("$dataDir/daily_matched.json", $seed['dailyMatched'] ?? []);
    write_json_file_atomic("$dataDir/turning_points.json", $seed['turningPoints'] ?? []);
    if (isset($seed['progress'])) write_json_file_atomic("$dataDir/progress.json", $seed['progress']);
    write_json_file_atomic("$dataDir/next_open.json", $seed['nextOpen'] ?? null);
    write_json_file_atomic("$dataDir/open_trades.json", $seed['openTrades'] ?? null);

    echo json_encode(['ok' => true, 'seeded' => true]);
    exit;
}

// -----------------------------------------------------------------------
// incremental per-trade update
// -----------------------------------------------------------------------
if (array_key_exists('openTrades', $body) && !validate_open_trades($body['openTrades'])) fail(400, 'invalid openTrades');

if (isset($body['current'])) {
    if (!validate_current($body['current'])) fail(400, 'invalid current');
    write_json_file_atomic("$dataDir/current.json", $body['current']);
}

if (isset($body['balancePoint'])) {
    if (!validate_balance_point($body['balancePoint'])) fail(400, 'invalid balancePoint');
    $balances = read_json_file("$dataDir/balances.json", []);
    $date = $body['balancePoint']['date'];
    $balances = array_values(array_filter($balances, fn($b) => ($b['date'] ?? null) !== $date));
    $balances[] = $body['balancePoint'];
    usort($balances, fn($a, $b) => strcmp($a['date'], $b['date']));
    $balances = array_slice($balances, -MAX_BALANCE_POINTS);
    write_json_file_atomic("$dataDir/balances.json", $balances);
}

if (isset($body['trade'])) {
    if (!validate_trade($body['trade'])) fail(400, 'invalid trade');
    $removeHashes = $body['removeTradeHashes'] ?? [];
    if (!is_array($removeHashes)) fail(400, 'invalid removeTradeHashes');
    $trades = read_json_file("$dataDir/trades.json", []);
    $hash = $body['trade']['hash'];
    $drop = array_merge([$hash], $removeHashes);
    $trades = array_values(array_filter($trades, fn($t) => !in_array($t['hash'] ?? null, $drop, true)));
    $trades[] = $body['trade'];
    usort($trades, fn($a, $b) => $a['timestamp'] <=> $b['timestamp']);
    $trades = array_slice($trades, -MAX_TRADES);
    write_json_file_atomic("$dataDir/trades.json", $trades);
}

if (isset($body['dailyEntry']) && $body['dailyEntry'] !== null) {
    if (!validate_daily_entry($body['dailyEntry'])) fail(400, 'invalid dailyEntry');
    $daily = read_json_file("$dataDir/daily_matched.json", []);
    $date = $body['dailyEntry']['date'];
    $daily = array_values(array_filter($daily, fn($d) => ($d['date'] ?? null) !== $date));
    $daily[] = $body['dailyEntry'];
    usort($daily, fn($a, $b) => strcmp($a['date'], $b['date']));
    write_json_file_atomic("$dataDir/daily_matched.json", $daily);
}

if (isset($body['turningPoints'])) {
    foreach ($body['turningPoints'] as $p) if (!validate_turning_point($p)) fail(400, 'invalid turningPoints entry');
    write_json_file_atomic("$dataDir/turning_points.json", $body['turningPoints']);
}

if (isset($body['progress'])) {
    if (!validate_progress($body['progress'])) fail(400, 'invalid progress');
    write_json_file_atomic("$dataDir/progress.json", $body['progress']);
}

if (array_key_exists('nextOpen', $body)) {
    if ($body['nextOpen'] !== null && (!validate_trade($body['nextOpen']) || $body['nextOpen']['status'] !== 'open')) fail(400, 'invalid nextOpen');
    write_json_file_atomic("$dataDir/next_open.json", $body['nextOpen']);
}

if (array_key_exists('openTrades', $body)) {
    write_json_file_atomic("$dataDir/open_trades.json", $body['openTrades']);
}

echo json_encode(['ok' => true]);