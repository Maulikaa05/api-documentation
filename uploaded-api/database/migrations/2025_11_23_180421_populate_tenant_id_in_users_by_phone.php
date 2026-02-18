<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     * Populates tenant_id in users table by matching phone numbers
     */
    public function up(): void
    {
        // Get all users with role 'tenant' and null tenant_id
        $users = DB::table('users')
            ->where('role', 'tenant')
            ->whereNull('tenant_id')
            ->get();

        $updated = 0;
        $notFound = [];

        foreach ($users as $user) {
            // Remove non-numeric characters from mobile for matching
            $cleanUserMobile = preg_replace('/\D/', '', $user->mobile ?? '');
            
            if (empty($cleanUserMobile)) {
                $notFound[] = "User ID {$user->id}: No mobile number";
                continue;
            }

            // Get all tenants and match by cleaned mobile number
            $tenants = DB::table('tenants')->get();
            $matchedTenant = null;

            foreach ($tenants as $tenant) {
                $cleanTenantMobile = preg_replace('/\D/', '', $tenant->mobile ?? '');
                
                // Match if cleaned mobile numbers are the same
                if ($cleanTenantMobile === $cleanUserMobile) {
                    $matchedTenant = $tenant;
                    break;
                }
            }

            if ($matchedTenant) {
                DB::table('users')
                    ->where('id', $user->id)
                    ->update(['tenant_id' => $matchedTenant->id]);
                $updated++;
            } else {
                $notFound[] = "User ID {$user->id} (Mobile: {$user->mobile}): No matching tenant found";
            }
        }

        // Log results
        if ($updated > 0 || !empty($notFound)) {
            \Log::info("Populated tenant_id in users table", [
                'updated' => $updated,
                'not_found' => $notFound
            ]);
        }
    }

    /**
     * Reverse the migrations.
     * Note: This cannot be safely reversed as we don't know which tenant_id values
     * were originally null vs. which were populated by this migration.
     */
    public function down(): void
    {
        // Cannot safely reverse - would affect legitimately set tenant_id values
        // If needed, you could set tenant_id to null for users where role = 'tenant'
        // but this is not recommended as it would break relationships
    }
};
