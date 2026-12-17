<?php

namespace App\Services\Drivers;

use App\Models\AppSetting;
use App\Models\LinkedinAccount;

class Drivers
{
    public static function liveMode(): bool
    {
        return (bool) AppSetting::get('safety.live_mode', false);
    }

    public static function for(LinkedinAccount $a): LinkedinDriver
    {
        if ($a->driver === 'browser' && static::liveMode()) {
            return new BrowserDriver();
        }

        return new SimulatedDriver();
    }
}
