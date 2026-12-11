<?php

namespace App\Domain;

use Illuminate\Support\Facades\Http;
use RuntimeException;

class GotenbergPdfService
{
    public function renderHtmlToPdf(string $html): string
    {
        $url = rtrim((string) config('services.gotenberg.url', env('GOTENBERG_URL', 'http://gotenberg:3000')), '/');

        $response = Http::timeout(45)
            ->attach('files', $html, 'index.html', ['Content-Type' => 'text/html; charset=utf-8'])
            ->post("{$url}/forms/chromium/convert/html", [
                'paperWidth' => '8.27',
                'paperHeight' => '11.69',
                'marginTop' => '0.4',
                'marginBottom' => '0.4',
                'marginLeft' => '0.4',
                'marginRight' => '0.4',
                'printBackground' => 'true',
                'emulatedMediaType' => 'print',
            ]);

        if (! $response->successful()) {
            throw new RuntimeException('PDF generation failed via Gotenberg: HTTP ' . $response->status());
        }

        return $response->body();
    }
}
