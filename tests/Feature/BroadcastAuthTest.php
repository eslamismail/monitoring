<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BroadcastAuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['broadcasting.default' => 'pusher']);
        config(['broadcasting.connections.pusher.driver' => 'pusher']);
        config(['broadcasting.connections.pusher.key' => 'test-key']);
        config(['broadcasting.connections.pusher.secret' => 'test-secret']);
        config(['broadcasting.connections.pusher.app_id' => 'test-id']);
    }

    public function test_broadcasting_auth_route_exists_and_is_protected()
    {
        // 1. Guest request should be forbidden (or redirect to login depending on middleware)
        // Since we used 'web' middleware which includes 'auth' usually, or at least StartSession.
        // Broadcast::routes() applies 'web' group.
        // The default BroadcastController uses 'auth' middleware? No, it uses the middleware passed to routes().
        // I passed ['middleware' => ['web']].
        // Actually, Broadcast::routes() registers the route. The middleware passed is applied.
        // Usually 'web' doesn't enforce auth, just session.
        // But the controller checks for user. If no user, it returns 403.

        $response = $this->postJson('/broadcasting/auth', [
            'channel_name' => 'private-nonexistent',
            'socket_id' => '1.1',
        ]);

        if ($response->status() !== 403) {
            dump($response->status(), $response->getContent());
        }
        $response->assertStatus(403);
    }

    public function test_authenticated_user_can_authenticate()
    {
        $user = User::factory()->create();

        $this->actingAs($user);

        // We need a valid channel defined in routes/channels.php
        // 'device.{deviceId}' is defined.
        // Let's use a dummy device ID.

        $response = $this->postJson('/broadcasting/auth', [
            'channel_name' => 'private-device.999',
            'socket_id' => '1.1',
        ]);

        // Should be 200 OK because the callback returns true
        $response->assertStatus(200);
    }
}
