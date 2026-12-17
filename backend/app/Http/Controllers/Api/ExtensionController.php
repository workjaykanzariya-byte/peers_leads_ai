<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use App\Models\Campaign;
use App\Models\CampaignLead;
use App\Models\Contact;
use App\Models\ContactList;
use App\Services\ContactStore;
use App\Services\EmailFinder;
use App\Services\Enricher;
use App\Support\Ws;
use Illuminate\Http\Request;

/** Endpoints used by the Peers Leads Chrome extension (side panel on LinkedIn profiles). */
class ExtensionController extends Controller
{
    protected function publicId(?string $url): ?string
    {
        if (! $url || ! preg_match('~linkedin\.com/in/([^/?\#]+)~i', $url, $m)) {
            return null;
        }

        return urldecode($m[1]);
    }

    protected function present(?Contact $c): ?array
    {
        if (! $c) {
            return null;
        }
        $c->load(['list:id,name', 'campaignLeads:id,contact_id,campaign_id,status', 'campaignLeads.campaign:id,name,status']);

        return $c->toArray() + ['app_url' => rtrim(config('app.frontend_url', 'http://127.0.0.1:5180'), '/').'/contacts?open='.$c->id];
    }

    /** Who am I + lists and campaigns for the pickers. */
    public function me(Request $r)
    {
        $ws = Ws::id();

        return [
            'user' => $r->user()->only(['id', 'name', 'email']),
            'lists' => ContactList::where('workspace_id', $ws)->orderBy('name')->get(['id', 'name']),
            'campaigns' => Campaign::where('workspace_id', $ws)->whereIn('status', ['draft', 'running', 'paused'])->latest()->get(['id', 'name', 'status']),
            'enrichment' => Enricher::provider(),
        ];
    }

    /** Is this LinkedIn profile already in Peers Leads? */
    public function lookup(Request $r)
    {
        $pid = $this->publicId($r->input('url'));
        $c = $pid ? Contact::where('workspace_id', Ws::id())->where('public_id', $pid)->first() : null;

        return ['contact' => $this->present($c)];
    }

    /** Save the profile the user is looking at, merge contact info, find an email, optionally add to a list/campaign. */
    public function save(Request $r)
    {
        $d = $r->validate([
            'profile' => 'required|array',
            'profile.linkedin_url' => 'required|string',
            'contact_info' => 'nullable|array',
            'company' => 'nullable|array',
            'list_id' => 'nullable|integer',
            'campaign_id' => 'nullable|integer',
            'find_email' => 'nullable|boolean',
        ]);
        $ws = Ws::id();
        $p = $d['profile'];
        $info = $d['contact_info'] ?? [];
        $fields = ContactStore::clean($p);
        foreach (['about', 'website', 'phone'] as $k) {
            if (! empty($p[$k])) {
                $fields[$k] = $p[$k];
            }
        }
        $emails = array_values(array_filter($info['emails'] ?? []));
        $phones = array_values(array_filter($info['phones'] ?? []));
        $sites = array_values(array_filter($info['websites'] ?? []));
        if ($emails) {
            $fields['email'] = $emails[0];
            $fields['email_status'] = 'linkedin';
        }
        if ($phones) {
            $fields['phone'] = $phones[0];
        }
        if ($sites && empty($fields['website'])) {
            $fields['website'] = $sites[0];
        }
        $fields['source'] = $fields['source'] ?? 'extension';
        if (! empty($d['list_id']) && ContactList::where('workspace_id', $ws)->whereKey($d['list_id'])->exists()) {
            $fields['contact_list_id'] = $d['list_id'];
        }
        $fields = array_merge(\App\Services\CompanyInfo::contactFields($d['company'] ?? null), $fields);
        $c = ContactStore::upsert($fields, $ws);
        \App\Services\CompanyInfo::attach($c, $d['company'] ?? null);

        $custom = $c->custom_fields ?? [];
        $custom['linkedin_contact_info'] = array_filter([
            'emails' => $emails, 'phones' => $phones, 'websites' => $sites,
            'twitter' => $info['twitter'] ?? null, 'birthday' => $info['birthday'] ?? null,
            'read_at' => now()->toDateTimeString(),
        ]);
        $c->custom_fields = $custom;
        $c->save();

        $found = ['source' => $emails ? 'linkedin' : null];
        if (! $c->email || ! $c->phone || $c->email_status === 'guessed') {
            $e = Enricher::enrich($c);
            if ($e && (! empty($e['email']) || ! empty($e['phone']))) {
                $found = $e;
            } elseif (! $c->email && ($d['find_email'] ?? true)) {
                $g = EmailFinder::find($c);
                $found = ['source' => $g['email'] ? 'guessed' : null, 'note' => trim(($e['note'] ?? '').' '.($g['reason'] ?? ''))];
            }
        }

        if (! empty($d['campaign_id'])) {
            $camp = Campaign::where('workspace_id', $ws)->find($d['campaign_id']);
            if ($camp) {
                CampaignLead::firstOrCreate(['campaign_id' => $camp->id, 'contact_id' => $c->id], [
                    'status' => 'queued', 'next_action_at' => $camp->status === 'running' ? now() : null,
                ]);
            }
        }

        return ['contact' => $this->present($c->fresh()), 'enrichment' => $found];
    }

    /** Look up email/phone with the lookup service without saving anything (the panel shows it; Save keeps it). */
    public function enrich(Request $r)
    {
        $p = $r->validate(['profile' => 'required|array', 'profile.linkedin_url' => 'required|string'])['profile'];
        if (! Enricher::provider()['enabled']) {
            return ['source' => null, 'note' => 'No lookup service set up'];
        }
        $c = new Contact(ContactStore::clean($p));

        return Enricher::enrich($c, false) ?? ['source' => null];
    }

    /** Settings for the optional enrichment provider (Apollo or Hunter API key). */
    public function settings()
    {
        return Enricher::provider() + ['has_key' => (bool) AppSetting::get('enrich.key')];
    }

    public function saveSettings(Request $r)
    {
        $d = $r->validate(['provider' => 'nullable|in:,apollo,hunter,lusha', 'key' => 'nullable|string|max:200']);
        AppSetting::put('enrich.provider', $d['provider'] ?? '');
        if (array_key_exists('key', $d) && $d['key'] !== null) {
            AppSetting::put('enrich.key', $d['key'] === '' ? null : encrypt($d['key']));
        }

        return $this->settings();
    }

    /** The extension as a zip, built from the project's extension folder. */
    public function download()
    {
        $dir = base_path('../extension');
        abort_unless(is_dir($dir), 404, 'Extension folder missing');
        $zipPath = storage_path('app/peers-leads-extension.zip');
        $zip = new \ZipArchive();
        $zip->open($zipPath, \ZipArchive::CREATE | \ZipArchive::OVERWRITE);
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS));
        foreach ($it as $f) {
            $rel = str_replace('\\', '/', substr($f->getPathname(), strlen($dir) + 1));
            $zip->addFile($f->getPathname(), $rel);
        }
        $zip->close();

        // Files sit at the top of the zip, so "Extract All" gives one folder with manifest.json directly inside.
        return response()->download($zipPath, 'peers-leads-extension.zip');
    }
}
