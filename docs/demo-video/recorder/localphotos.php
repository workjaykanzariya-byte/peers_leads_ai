<?php
// Demo database only: point sample photos at the local copies served on 127.0.0.1:5181/photos.
if (DB::connection()->getDatabaseName() !== 'peers_leads_demo') { echo "wrong db\n"; return; }
$dir = 'C:/Users/123/AppData/Local/Temp/claude/s/369698881832/scratchpad/demo/photos';
$have = array_map('basename', glob($dir.'/*.jpg'));
$pool = ['men' => array_values(array_filter($have, fn ($f) => str_starts_with($f, 'men-'))), 'women' => array_values(array_filter($have, fn ($f) => str_starts_with($f, 'women-')))];
$i = ['men' => 0, 'women' => 0];
foreach (App\Models\Contact::whereNotNull('avatar_url')->orderBy('id')->get() as $c) {
    if (! preg_match('~/(men|women)[/-](\d+)\.jpg$~', $c->avatar_url, $m)) continue;
    $f = "{$m[1]}-{$m[2]}.jpg";
    if (! in_array($f, $have) && $pool[$m[1]]) { $f = $pool[$m[1]][$i[$m[1]]++ % count($pool[$m[1]])]; }
    $c->update(['avatar_url' => 'http://127.0.0.1:5181/photos/'.$f]);
}
echo count($have)." photos\n";
