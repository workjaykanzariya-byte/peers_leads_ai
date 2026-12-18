<?php

use App\Http\Controllers\Api\AccountController as Acc;
use App\Http\Controllers\Api\AdminController as Adm;
use App\Http\Controllers\Api\AuthController as Auth;
use App\Http\Controllers\Api\CampaignController as Camp;
use App\Http\Controllers\Api\ContactController as Con;
use App\Http\Controllers\Api\InboxController as Inb;
use App\Http\Controllers\Api\KnowledgeController as Kb;
use Illuminate\Support\Facades\Route;

Route::get('/setup-status', [Auth::class, 'setupStatus']);
Route::post('/setup', [Auth::class, 'setup']);
Route::post('/login', [Auth::class, 'login'])->middleware('throttle:10,1');
Route::get('/extension/download', [\App\Http\Controllers\Api\ExtensionController::class, 'download']);

Route::middleware(['auth:sanctum', \App\Http\Middleware\WorkspaceAccess::class, \App\Http\Middleware\MemberAccess::class])->group(function () {
    Route::get('/me', [Auth::class, 'me']);
    Route::get('/extension/me', [\App\Http\Controllers\Api\ExtensionController::class, 'me']);
    Route::get('/extension/lookup', [\App\Http\Controllers\Api\ExtensionController::class, 'lookup']);
    Route::post('/extension/save', [\App\Http\Controllers\Api\ExtensionController::class, 'save']);
    Route::post('/extension/enrich', [\App\Http\Controllers\Api\ExtensionController::class, 'enrich']);
    Route::get('/extension/settings', [\App\Http\Controllers\Api\ExtensionController::class, 'settings']);
    Route::put('/extension/settings', [\App\Http\Controllers\Api\ExtensionController::class, 'saveSettings']);
    Route::post('/logout', [Auth::class, 'logout']);
    Route::put('/me', [Auth::class, 'updateProfile']);
    Route::put('/me/password', [Auth::class, 'changePassword']);
    Route::get('/me/tokens', [Auth::class, 'tokens']);
    Route::post('/me/tokens', [Auth::class, 'createToken']);
    Route::delete('/me/tokens/{id}', [Auth::class, 'deleteToken']);

    Route::get('/dashboard', [Adm::class, 'dashboard']);

    // Senders
    Route::get('/linkedin-accounts', [Acc::class, 'index']);
    Route::post('/linkedin-accounts', [Acc::class, 'store']);
    Route::get('/linkedin-accounts/{account}', [Acc::class, 'show']);
    Route::put('/linkedin-accounts/{account}', [Acc::class, 'update']);
    Route::delete('/linkedin-accounts/{account}', [Acc::class, 'destroy']);
    Route::post('/linkedin-accounts/{account}/reconnect', [Acc::class, 'reconnect']);
    Route::get('/linkedin-accounts/{account}/remote-frame', [Acc::class, 'remoteFrame']);
    Route::post('/linkedin-accounts/{account}/remote-input', [Acc::class, 'remoteInput']);
    Route::post('/linkedin-accounts/{account}/remote-close', [Acc::class, 'remoteClose']);
    Route::get('/email-accounts', [Acc::class, 'emailIndex']);
    Route::post('/email-accounts', [Acc::class, 'emailStore']);
    Route::put('/email-accounts/{mailbox}', [Acc::class, 'emailUpdate']);
    Route::delete('/email-accounts/{mailbox}', [Acc::class, 'emailDestroy']);
    Route::post('/email-accounts/{mailbox}/health', [Acc::class, 'emailHealth']);
    Route::post('/email-accounts/{mailbox}/test', [Acc::class, 'emailTest']);

    // Contacts & connections
    Route::get('/contacts', [Con::class, 'index']);
    Route::post('/contacts', [Con::class, 'store']);
    Route::get('/contacts/export', [Con::class, 'export']);
    Route::get('/contacts/tags', [Con::class, 'tags']);
    Route::get('/contacts/list-counts', [Con::class, 'listCounts']);
    Route::post('/contacts/import', [Con::class, 'import']);
    Route::post('/contacts/bulk', [Con::class, 'bulk']);
    Route::get('/contacts/{contact}', [Con::class, 'show']);
    Route::post('/contacts/{contact}/posts', [Con::class, 'posts']);
    Route::post('/contacts/{contact}/refresh-details', [Con::class, 'refreshDetails']);
    Route::post('/contacts-refresh-details', [Con::class, 'refreshMany']);
    Route::put('/contacts/{contact}', [Con::class, 'update']);
    Route::get('/lists', [Con::class, 'lists']);
    Route::post('/lists', [Con::class, 'storeList']);
    Route::put('/lists/{list}', [Con::class, 'updateList']);
    Route::delete('/lists/{list}', [Con::class, 'destroyList']);
    Route::post('/connections/sync', [Con::class, 'syncConnections']);
    Route::post('/connections/withdraw', [Con::class, 'withdraw']);
    Route::get('/dnc', [Con::class, 'dnc']);
    Route::post('/dnc', [Con::class, 'storeDnc']);
    Route::delete('/dnc/{entry}', [Con::class, 'destroyDnc']);

    // Campaigns
    Route::get('/campaigns', [Camp::class, 'index']);
    Route::get('/campaigns/presets', [Camp::class, 'presets']);
    Route::post('/campaigns/preview', [Camp::class, 'preview']);
    Route::post('/campaigns', [Camp::class, 'store']);
    Route::get('/campaigns/{campaign}', [Camp::class, 'show']);
    Route::put('/campaigns/{campaign}', [Camp::class, 'update']);
    Route::delete('/campaigns/{campaign}', [Camp::class, 'destroy']);
    Route::post('/campaigns/{campaign}/status', [Camp::class, 'setStatus']);
    Route::post('/campaigns/{campaign}/finding', [Camp::class, 'setFinding']);
    Route::post('/campaigns/{campaign}/duplicate', [Camp::class, 'duplicate']);
    Route::get('/campaigns/{campaign}/leads', [Camp::class, 'leads']);
    Route::post('/campaigns/{campaign}/leads', [Camp::class, 'addLeads']);
    Route::post('/campaigns/{campaign}/leads/remove', [Camp::class, 'removeLeads']);
    Route::post('/campaigns/{campaign}/duplicates', [Camp::class, 'duplicates']);
    Route::get('/campaigns/{campaign}/activity', [Camp::class, 'activity']);
    Route::get('/campaigns/{campaign}/chart', [Camp::class, 'chart']);
    Route::get('/campaigns/{campaign}/variants', [Camp::class, 'variants']);

    // Inbox, pipeline, reminders
    Route::get('/inbox', [Inb::class, 'index']);
    Route::get('/inbox/counts', [Inb::class, 'counts']);
    Route::get('/conversations/{conversation}', [Inb::class, 'show']);
    Route::put('/conversations/{conversation}', [Inb::class, 'update']);
    Route::post('/conversations/{conversation}/reply', [Inb::class, 'reply']);
    Route::post('/conversations/{conversation}/regenerate', [Inb::class, 'regenerate']);
    Route::post('/conversations/{conversation}/simulate-reply', [Inb::class, 'simulateReply']);
    Route::post('/conversations/{conversation}/move', [Inb::class, 'moveCard']);
    Route::post('/messages/{message}/approve', [Inb::class, 'approve']);
    Route::post('/messages/{message}/reject', [Inb::class, 'reject']);
    Route::get('/pipeline/boards', [Inb::class, 'boards']);
    Route::post('/pipeline/add', [Inb::class, 'addToPipeline']);
    Route::post('/pipeline/boards', [Inb::class, 'storeBoard']);
    Route::get('/pipeline/boards/{board}', [Inb::class, 'boardView']);
    Route::put('/pipeline/boards/{board}', [Inb::class, 'updateBoard']);
    Route::delete('/pipeline/boards/{board}', [Inb::class, 'destroyBoard']);
    Route::post('/pipeline/boards/{board}/stages', [Inb::class, 'storeStage']);
    Route::put('/pipeline/stages/{stage}', [Inb::class, 'updateStage']);
    Route::delete('/pipeline/stages/{stage}', [Inb::class, 'destroyStage']);
    Route::get('/reminders', [Inb::class, 'reminders']);
    Route::post('/reminders', [Inb::class, 'storeReminder']);
    Route::put('/reminders/{reminder}', [Inb::class, 'updateReminder']);
    Route::delete('/reminders/{reminder}', [Inb::class, 'destroyReminder']);

    // Knowledge base, templates, social signals
    Route::get('/knowledge-bases', [Kb::class, 'kbIndex']);
    Route::post('/knowledge-bases', [Kb::class, 'kbStore']);
    Route::post('/knowledge-bases/read-website', [Kb::class, 'readWebsite']);
    Route::post('/knowledge-bases/learn-style', [Kb::class, 'learnStyle']);
    Route::post('/knowledge-bases/test-reply', [Kb::class, 'testReply']);
    Route::get('/knowledge-bases/{kb}', [Kb::class, 'kbShow']);
    Route::put('/knowledge-bases/{kb}', [Kb::class, 'kbUpdate']);
    Route::delete('/knowledge-bases/{kb}', [Kb::class, 'kbDestroy']);
    Route::get('/templates', [Kb::class, 'templates']);
    Route::post('/templates', [Kb::class, 'storeTemplate']);
    Route::put('/templates/{template}', [Kb::class, 'updateTemplate']);
    Route::delete('/templates/{template}', [Kb::class, 'destroyTemplate']);
    Route::get('/social-signals', [Kb::class, 'signals']);
    Route::get('/social-signals/posts', [Kb::class, 'posts']);
    Route::post('/social-signals', [Kb::class, 'storeSignal']);
    Route::put('/social-signals/{signal}', [Kb::class, 'updateSignal']);
    Route::delete('/social-signals/{signal}', [Kb::class, 'destroySignal']);
    Route::post('/social-signals/{signal}/run', [Kb::class, 'run']);

    // Settings & admin
    Route::get('/settings', [Adm::class, 'settings']);
    Route::put('/settings', [Adm::class, 'saveSettings']);
    Route::post('/settings/safety', [Adm::class, 'safety']);
    Route::post('/settings/rescore', [Adm::class, 'rescoreAll']);
    Route::post('/engine/run', [Adm::class, 'runEngine']);
    Route::get('/team', [\App\Http\Controllers\Api\TeamController::class, 'index']);
    Route::get('/team/me', [\App\Http\Controllers\Api\TeamController::class, 'me']);
    Route::post('/team/assign', [\App\Http\Controllers\Api\TeamController::class, 'assign']);
    Route::get('/users', [Adm::class, 'users']);
    Route::post('/users', [Adm::class, 'storeUser']);
    Route::put('/users/{user}', [Adm::class, 'updateUser']);
    Route::delete('/users/{user}', [Adm::class, 'destroyUser']);
    Route::get('/workspaces', [Adm::class, 'workspaces']);
    Route::post('/workspaces', [Adm::class, 'storeWorkspace']);
    Route::put('/workspaces/{workspace}', [Adm::class, 'updateWorkspace']);
    Route::delete('/workspaces/{workspace}', [Adm::class, 'destroyWorkspace']);
    Route::get('/integrations', [Adm::class, 'integrations']);
    Route::post('/integrations', [Adm::class, 'saveIntegration']);
    Route::post('/integrations/{provider}/test', [Adm::class, 'testIntegration']);
    Route::delete('/integrations/{provider}', [Adm::class, 'deleteIntegration']);
});
