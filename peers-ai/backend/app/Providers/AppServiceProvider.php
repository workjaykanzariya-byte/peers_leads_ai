<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // The local AI model can take minutes (website reading, call notes, tests); PHP's 60s web limit is too short.
        if (! $this->app->runningInConsole()) {
            set_time_limit(900);
        }
        \Illuminate\Support\Facades\Route::model('kb', \App\Models\KnowledgeBase::class);
        \Illuminate\Support\Facades\Route::model('doc', \App\Models\KbDoc::class);
        \Illuminate\Support\Facades\Route::model('phone', \App\Models\PhoneNumber::class);
        \Illuminate\Support\Facades\Route::model('row', \App\Models\CampaignContact::class);
        \Illuminate\Support\Facades\Route::model('chat', \App\Models\BuilderChat::class);
        \Illuminate\Support\Facades\Route::model('key', \App\Models\ApiKey::class);
        //
    }
}
