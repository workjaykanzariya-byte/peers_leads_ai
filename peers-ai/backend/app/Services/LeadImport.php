<?php

namespace App\Services;

use App\Models\Contact;

/**
 * Reads a CSV file or pasted lines and says, for each row, whether it can be added, and if not, why.
 * The same rules are used for the check screen and for the real import, so what you see is what is added.
 */
class LeadImport
{
    public const PHONE_COLS = ['phone', 'phone_number', 'mobile', 'mobile_number', 'number', 'contact', 'contact_number', 'whatsapp', 'phone_no', 'mobile_no'];

    public const NAME_COLS = ['name', 'full_name', 'contact_name', 'person'];

    /** @return array{rows: array, error: ?string, columns: array} */
    public static function fromCsv(string $path): array
    {
        $raw = file_get_contents($path);
        if (! mb_check_encoding($raw, 'UTF-8')) {
            $raw = mb_convert_encoding($raw, 'UTF-8', 'Windows-1252');
        }
        $lines = preg_split('/\r\n|\r|\n/', trim(preg_replace('/^\xEF\xBB\xBF/', '', $raw)));
        $lines = array_values(array_filter($lines, fn ($l) => trim($l, " ,;\t") !== ''));
        if (! $lines) {
            return ['rows' => [], 'columns' => [], 'error' => 'The file is empty.'];
        }
        $sep = substr_count($lines[0], ';') > substr_count($lines[0], ',') ? ';' : (substr_count($lines[0], "\t") > substr_count($lines[0], ',') ? "\t" : ',');
        $head = array_map(fn ($h) => trim(preg_replace('/\W+/', '_', strtolower(trim($h))), '_'), str_getcsv(array_shift($lines), $sep));
        $phoneCol = collect(self::PHONE_COLS)->first(fn ($c) => in_array($c, $head));
        if (! $phoneCol) {
            return ['rows' => [], 'columns' => $head, 'error' => 'No phone column found. The first row must hold column names, and one of them must be "phone". Your columns are: '.implode(', ', array_filter($head) ?: ['(none)']).'. Download the sample file to see the right layout.'];
        }
        $rows = [];
        foreach ($lines as $i => $line) {
            $cells = str_getcsv($line, $sep);
            $rec = array_combine($head, array_pad(array_slice($cells, 0, count($head)), count($head), ''));
            $rec = array_map(fn ($v) => trim((string) $v), $rec);
            $name = collect(self::NAME_COLS)->map(fn ($c) => $rec[$c] ?? '')->first(fn ($v) => $v !== '') ?? '';
            $rows[] = ['row' => $i + 2, 'phone_raw' => $rec[$phoneCol], 'first_name' => $rec['first_name'] ?? null, 'last_name' => $rec['last_name'] ?? null, 'name' => $name, 'rec' => $rec];
        }

        return ['rows' => $rows, 'columns' => $head, 'error' => null];
    }

    /** Pasted text: one person per line, a name and a number in any order. */
    public static function fromText(string $text): array
    {
        $rows = [];
        foreach (preg_split('/\r?\n/', $text) as $i => $l) {
            if (trim($l) === '') {
                continue;
            }
            preg_match('/\+?[\d][\d\s().-]{4,}\d|\d+(\.\d+)?E\+\d+/i', $l, $m);
            $num = $m[0] ?? '';
            $name = trim(str_replace($num, '', $l), " \t,;|:-");
            $rows[] = ['row' => $i + 1, 'phone_raw' => $num !== '' ? $num : trim($l), 'name' => $num !== '' ? $name : '', 'first_name' => null, 'last_name' => null, 'rec' => [], 'no_number' => $num === ''];
        }

        return ['rows' => $rows, 'columns' => [], 'error' => null];
    }

    /** One phone number: the number to save, or why it cannot be used. */
    public static function phone(string $raw): array
    {
        $v = trim($raw);
        if ($v === '') {
            return [null, 'No phone number'];
        }
        if (preg_match('/^\d+(\.\d+)?E\+?\d+$/i', $v)) {
            return [null, 'Excel changed the number into a short form (like 9.19E+11). In Excel, set the phone column to Text, type the numbers again and save.'];
        }
        if (preg_match('/[a-z]/i', $v)) {
            return [null, 'Has letters, not only a number'];
        }
        $plus = str_starts_with(ltrim($v), '+') || str_starts_with(ltrim($v), '00');
        $d = preg_replace('/\D/', '', $v);
        if (str_starts_with(ltrim($v), '00')) {
            $d = substr($d, 2);
        }
        if (! $plus && strlen($d) === 11 && $d[0] === '0') {
            $d = substr($d, 1); // 098765 43210
        }
        if (! $plus && strlen($d) === 12 && str_starts_with($d, '91')) {
            $plus = true;
        }
        if (! $plus) {
            if (strlen($d) < 10) {
                return [null, 'Too short: '.strlen($d).' digits. An Indian mobile number has 10 digits.'];
            }
            if (strlen($d) > 10) {
                return [null, 'Too long: '.strlen($d).' digits. Use 10 digits, or put + and the country code first (like +971…).'];
            }
            $d = '91'.$d;
        }
        if (strlen($d) < 8) {
            return [null, 'Too short to be a phone number'];
        }
        if (strlen($d) > 15) {
            return [null, 'Too long to be a phone number'];
        }
        if (str_starts_with($d, '91')) {
            if (strlen($d) !== 12) {
                return [null, 'An Indian number needs 10 digits after +91; this has '.(strlen($d) - 2).'.'];
            }
            if (! in_array($d[2], ['6', '7', '8', '9'])) {
                return [null, 'Indian mobile numbers start with 6, 7, 8 or 9. Landline numbers cannot be called.'];
            }
            if (preg_match('/^(\d)\1{9}$/', substr($d, 2))) {
                return [null, 'Looks like a made-up number (same digit 10 times)'];
            }
        }

        return ['+'.$d, null];
    }

    /**
     * Checks every row. status: new (will be added), update (already in Leads; details added), invalid, repeat (same number earlier in the file).
     */
    public static function check(int $ws, array $rows): array
    {
        $seen = [];
        $out = [];
        $keys = [];
        foreach ($rows as $r) {
            [$phone, $why] = ! empty($r['no_number']) ? [null, 'No phone number on this line'] : self::phone($r['phone_raw']);
            $r['phone'] = $phone;
            $r['reason'] = $why;
            $r['status'] = $why ? 'invalid' : 'new';
            if ($phone) {
                $k = Leads::phoneKey($phone);
                if (isset($seen[$k])) {
                    $r['status'] = 'repeat';
                    $r['reason'] = 'Same number as row '.$seen[$k].', so it is added once';
                } else {
                    $seen[$k] = $r['row'];
                    $keys[] = $k;
                }
            }
            $email = $r['rec']['email'] ?? '';
            if ($r['status'] === 'new' && $email !== '' && ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $r['warning'] = 'Email "'.$email.'" looks wrong, so it is left empty';
            }
            $out[] = $r;
        }
        // which numbers are already leads
        $have = [];
        foreach (array_chunk($keys, 500) as $chunk) {
            Contact::where('workspace_id', $ws)->where(function ($q) use ($chunk) {
                foreach ($chunk as $k) {
                    $q->orWhere('phone', 'like', '%'.$k);
                }
            })->get(['id', 'phone', 'first_name', 'last_name', 'status', 'do_not_call'])->each(function ($c) use (&$have) {
                $have[Leads::phoneKey($c->phone)] = $c;
            });
        }
        foreach ($out as &$r) {
            if ($r['status'] === 'new' && ($c = $have[Leads::phoneKey($r['phone'])] ?? null)) {
                $r['status'] = 'update';
                $r['existing'] = trim($c->first_name.' '.$c->last_name) ?: null;
                if ($c->do_not_call) {
                    $r['warning'] = 'Already in Leads and marked Do not call; campaigns will skip them';
                }
            }
        }

        return $out;
    }

    /** Counts and the rows a person needs to see (problems first), for the check screen. */
    public static function summary(array $checked): array
    {
        $c = collect($checked);

        return [
            'total' => $c->count(),
            'new' => $c->where('status', 'new')->count(),
            'update' => $c->where('status', 'update')->count(),
            'repeat' => $c->where('status', 'repeat')->count(),
            'invalid' => $c->where('status', 'invalid')->count(),
            'warnings' => $c->whereNotNull('warning')->count(),
            'reasons' => $c->where('status', 'invalid')->map(fn ($r) => preg_replace('/: \d+ digits.*|; this has \d+\.$/', '', $r['reason']))->countBy()->sortDesc(),
            'rows' => $c->map(fn ($r) => ['row' => $r['row'], 'name' => $r['name'] ?: trim(($r['first_name'] ?? '').' '.($r['last_name'] ?? '')), 'phone_raw' => $r['phone_raw'], 'phone' => $r['phone'],
                'status' => $r['status'], 'reason' => $r['reason'], 'warning' => $r['warning'] ?? null, 'existing' => $r['existing'] ?? null])->values()->take(5000),
        ];
    }
}
