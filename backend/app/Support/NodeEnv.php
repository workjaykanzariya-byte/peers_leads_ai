<?php

namespace App\Support;

/**
 * Environment for the Node/Playwright browser driver.
 *
 * `php artisan serve` on Windows passes only a few variables to the PHP web server
 * (and drops "SystemRoot" because of letter case). Node then crashes at start-up with
 * "Assertion failed: ncrypto::CSPRNG" because Windows crypto needs SystemRoot, and
 * Playwright can't find Chrome without LOCALAPPDATA / ProgramFiles. This rebuilds a
 * complete Windows environment with safe fallbacks.
 */
class NodeEnv
{
    public static function get(): array
    {
        if (PHP_OS_FAMILY !== 'Windows') {
            // Linux server: Chrome needs a writable HOME; everything else comes from the system.
            $home = base_path('../automation/.home');
            if (! is_dir($home)) {
                @mkdir($home, 0775, true);
            }

            return ['HOME' => $home, 'PATH' => '/usr/local/bin:/usr/bin:/bin', 'LANG' => 'C.UTF-8'];
        }
        $g = fn (string $k) => getenv($k) ?: ($_SERVER[$k] ?? $_ENV[$k] ?? null);
        $sysRoot = $g('SystemRoot') ?: $g('SYSTEMROOT') ?: $g('windir') ?: 'C:\\Windows';
        $drive = $g('SystemDrive') ?: substr($sysRoot, 0, 2);
        $user = $g('USERNAME') ?: get_current_user();
        $profile = $g('USERPROFILE') ?: $drive.'\\Users\\'.$user;

        $env = [
            'SystemRoot' => $sysRoot,
            'windir' => $sysRoot,
            'SystemDrive' => $drive,
            'USERNAME' => $user,
            'USERPROFILE' => $profile,
            'HOMEDRIVE' => $g('HOMEDRIVE') ?: $drive,
            'HOMEPATH' => $g('HOMEPATH') ?: substr($profile, 2),
            'APPDATA' => $g('APPDATA') ?: $profile.'\\AppData\\Roaming',
            'LOCALAPPDATA' => $g('LOCALAPPDATA') ?: $profile.'\\AppData\\Local',
            'TEMP' => $g('TEMP') ?: $profile.'\\AppData\\Local\\Temp',
            'TMP' => $g('TMP') ?: $profile.'\\AppData\\Local\\Temp',
            'ProgramFiles' => $g('ProgramFiles') ?: $drive.'\\Program Files',
            'ProgramFiles(x86)' => $g('ProgramFiles(x86)') ?: $drive.'\\Program Files (x86)',
            'ProgramData' => $g('ProgramData') ?: $drive.'\\ProgramData',
            'ComSpec' => $g('ComSpec') ?: $sysRoot.'\\System32\\cmd.exe',
            'PATHEXT' => $g('PATHEXT') ?: '.COM;.EXE;.BAT;.CMD',
            'PATH' => $g('PATH') ?: $g('Path') ?: $sysRoot.'\\System32;'.$sysRoot.';C:\\Program Files\\nodejs',
        ];
        if ($c = $g('COMPUTERNAME')) {
            $env['COMPUTERNAME'] = $c;
        }

        return $env;
    }
}
