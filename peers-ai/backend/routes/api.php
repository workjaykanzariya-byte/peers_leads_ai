<?php

use App\Http\Controllers\Api\AgentController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BuilderController;
use App\Http\Controllers\Api\CallController;
use App\Http\Controllers\Api\CampaignController;
use App\Http\Controllers\Api\ContactController;
use App\Http\Controllers\Api\KnowledgeController;
use App\Http\Controllers\Api\PhoneController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Middleware\AiAccess;
use Illuminate\Support\Facades\Route;

Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
Route::get('/health', fn () => ['ok' => true, 'app' => 'peers-ai']);

// Voice service (phone calls), protected by VOICE_SECRET.
Route::post('/voice/start', [\App\Http\Controllers\Api\VoiceController::class, 'start']);
Route::post('/voice/{call}/warm', [\App\Http\Controllers\Api\VoiceController::class, 'warm']);
Route::post('/voice/{call}/turn', [\App\Http\Controllers\Api\VoiceController::class, 'turn']);
Route::post('/voice/{call}/end', [\App\Http\Controllers\Api\VoiceController::class, 'end']);
Route::post('/voice/{call}/recording', [\App\Http\Controllers\Api\VoiceController::class, 'recording']);
// Call audio for the player in Call history. The call id is long and random, so the link can't be guessed.
Route::get('/recordings/{uid}', [\App\Http\Controllers\Api\VoiceController::class, 'play'])->where('uid', 'call_[a-z0-9]+');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/apps', [AuthController::class, 'apps']);

    Route::middleware(AiAccess::class)->group(function () {
        Route::get('/catalog', [AgentController::class, 'catalog']);
        Route::get('/agents', [AgentController::class, 'index']);
        Route::post('/agents', [AgentController::class, 'store']);
        Route::post('/agents/import', [AgentController::class, 'import']);
        Route::get('/agents/{agent}', [AgentController::class, 'show']);
        Route::put('/agents/{agent}', [AgentController::class, 'update']);
        Route::delete('/agents/{agent}', [AgentController::class, 'destroy']);
        Route::post('/agents/{agent}/duplicate', [AgentController::class, 'duplicate']);
        Route::post('/agents/{agent}/publish', [AgentController::class, 'publish']);
        Route::post('/agents/{agent}/tests', [\App\Http\Controllers\Api\SimulationController::class, 'save']);
        Route::delete('/agents/{agent}/tests/{id}', [\App\Http\Controllers\Api\SimulationController::class, 'destroy']);
        Route::post('/agents/{agent}/tests/{id}/run', [\App\Http\Controllers\Api\SimulationController::class, 'run']);
        Route::post('/agents/{agent}/restore/{version}', [AgentController::class, 'restore']);
        Route::get('/agents/{agent}/export', [AgentController::class, 'export']);
        Route::post('/agents/{agent}/improve', [AgentController::class, 'improve']);
        Route::post('/folders', [AgentController::class, 'folderStore']);
        Route::put('/folders/{folder}', [AgentController::class, 'folderUpdate']);
        Route::delete('/folders/{folder}', [AgentController::class, 'folderDestroy']);

        Route::get('/knowledge-bases', [KnowledgeController::class, 'index']);
        Route::post('/knowledge-bases', [KnowledgeController::class, 'store']);
        Route::get('/knowledge-bases/{kb}', [KnowledgeController::class, 'show']);
        Route::put('/knowledge-bases/{kb}', [KnowledgeController::class, 'update']);
        Route::delete('/knowledge-bases/{kb}', [KnowledgeController::class, 'destroy']);
        Route::post('/knowledge-bases/{kb}/docs', [KnowledgeController::class, 'add']);
        Route::get('/knowledge-bases/{kb}/docs/{doc}', [KnowledgeController::class, 'docShow']);
        Route::delete('/knowledge-bases/{kb}/docs/{doc}', [KnowledgeController::class, 'docDestroy']);
        Route::post('/knowledge-bases/{kb}/refresh', [KnowledgeController::class, 'refresh']);
        Route::get('/knowledge-bases/{kb}/search', [KnowledgeController::class, 'search']);

        Route::post('/calls/start', [CallController::class, 'start']);
        Route::post('/calls/{call}/turn', [CallController::class, 'turn']);
        Route::post('/calls/{call}/end', [CallController::class, 'end']);
        Route::get('/calls', [CallController::class, 'index']);
        Route::get('/calls/live', [CallController::class, 'live']);
        Route::get('/calls/{call}', [CallController::class, 'show']);
        Route::delete('/calls/{call}', [CallController::class, 'destroy']);
        Route::post('/calls/{call}/analyze', [CallController::class, 'reanalyze']);
        Route::get('/analytics', [CallController::class, 'analytics']);
        Route::get('/qa', [CallController::class, 'qa']);

        Route::get('/phone-numbers', [PhoneController::class, 'index']);
        Route::post('/phone-numbers', [PhoneController::class, 'store']);
        Route::put('/phone-numbers/{phone}', [PhoneController::class, 'update']);
        Route::delete('/phone-numbers/{phone}', [PhoneController::class, 'destroy']);
        Route::post('/phone-numbers/{phone}/test', [PhoneController::class, 'test']);
        Route::post('/phone-numbers/{phone}/call', [PhoneController::class, 'call']);

        Route::get('/contacts', [ContactController::class, 'index']);
        Route::post('/contacts', [ContactController::class, 'store']);
        Route::post('/contacts/import', [ContactController::class, 'import']);
        Route::get('/contacts/export', [ContactController::class, 'export']);
        Route::get('/contacts/summary', [ContactController::class, 'summary']);
        Route::post('/contacts/bulk', [ContactController::class, 'bulk']);
        Route::get('/lists', [\App\Http\Controllers\Api\ListController::class, 'index']);
        Route::post('/lists', [\App\Http\Controllers\Api\ListController::class, 'store']);
        Route::get('/lists/{list}', [\App\Http\Controllers\Api\ListController::class, 'show']);
        Route::put('/lists/{list}', [\App\Http\Controllers\Api\ListController::class, 'update']);
        Route::delete('/lists/{list}', [\App\Http\Controllers\Api\ListController::class, 'destroy']);
        Route::post('/lists/{list}/add', [\App\Http\Controllers\Api\ListController::class, 'add']);
        Route::post('/lists/{list}/remove', [\App\Http\Controllers\Api\ListController::class, 'remove']);
        Route::get('/contacts/{contact}', [ContactController::class, 'show']);
        Route::put('/contacts/{contact}', [ContactController::class, 'update']);
        Route::delete('/contacts/{contact}', [ContactController::class, 'destroy']);

        Route::get('/campaigns', [CampaignController::class, 'index']);
        Route::post('/campaigns', [CampaignController::class, 'store']);
        Route::get('/campaigns/{campaign}', [CampaignController::class, 'show']);
        Route::put('/campaigns/{campaign}', [CampaignController::class, 'update']);
        Route::post('/campaigns/{campaign}/status', [CampaignController::class, 'status']);
        Route::delete('/campaigns/{campaign}/contacts/{row}', [CampaignController::class, 'removeContact']);
        Route::delete('/campaigns/{campaign}', [CampaignController::class, 'destroy']);
        Route::post('/campaigns/{campaign}/next', [CampaignController::class, 'next']);
        Route::post('/campaigns/{campaign}/rows/{row}/result', [CampaignController::class, 'result']);
        Route::get('/campaigns/{campaign}/report', [CampaignController::class, 'report']);
        Route::get('/campaigns/{campaign}/report/export', [CampaignController::class, 'exportReport']);
        Route::post('/campaigns/{campaign}/save-list', [CampaignController::class, 'saveList']);
        Route::post('/campaigns/{campaign}/requeue', [CampaignController::class, 'requeue']);

        Route::get('/settings', [SettingsController::class, 'show']);
        Route::put('/settings', [SettingsController::class, 'update']);
        Route::post('/settings/providers', [SettingsController::class, 'saveProvider']);
        Route::delete('/settings/providers/{id}', [SettingsController::class, 'deleteProvider']);
        Route::post('/settings/providers/test', [SettingsController::class, 'testProvider']);
        Route::post('/settings/keys', [SettingsController::class, 'createKey']);
        Route::delete('/settings/keys/{key}', [SettingsController::class, 'deleteKey']);

        Route::get('/builder', [BuilderController::class, 'index']);
        Route::post('/builder', [BuilderController::class, 'store']);
        Route::get('/builder/{chat}', [BuilderController::class, 'show']);
        Route::post('/builder/{chat}/send', [BuilderController::class, 'send']);
        Route::delete('/builder/{chat}', [BuilderController::class, 'destroy']);
    });
});
