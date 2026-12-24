<?php

use Hyperlocalise\WordPress\Settings;
use PHPUnit\Framework\TestCase;

final class SettingsTest extends TestCase
{
    protected function tearDown(): void
    {
        unset($GLOBALS['hyperlocalise_test_options']);
    }

    /**
     * @param array<string, mixed> $stored
     */
    private function api_url(array $stored): string
    {
        $GLOBALS['hyperlocalise_test_options'] = [Settings::OPTION => $stored];
        return (new Settings())->api_url();
    }

    public function test_calls_the_public_api_by_default(): void
    {
        $this->assertSame('https://public-api.hyperlocalise.com', $this->api_url([]));
    }

    public function test_replaces_the_default_that_version_0_1_0_saved(): void
    {
        $this->assertSame('https://public-api.hyperlocalise.com', $this->api_url(['api_url' => 'https://api.hyperlocalise.com']));
        $this->assertSame('https://public-api.hyperlocalise.com', $this->api_url(['api_url' => 'https://api.hyperlocalise.com/']));
    }

    public function test_keeps_another_address(): void
    {
        $this->assertSame('http://localhost:8081', $this->api_url(['api_url' => 'http://localhost:8081/']));
    }
}
