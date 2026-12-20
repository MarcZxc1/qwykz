<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class AdminController extends Controller
{
    public function stats()
    {
        return response()->json([
            'users' => [
                'total' => User::count(),
                'admin' => User::where('role', 'ADMIN')->count(),
                'user' => User::where('role', 'USER')->count(),
            ],
        ]);
    }

    public function users()
    {
        return response()->json([
            'users' => User::query()
                ->select(['id', 'name', 'email', 'role', 'created_at'])
                ->latest()
                ->get(),
        ]);
    }

    public function createUser(Request $request)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:100'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'max:128'],
            'role' => ['sometimes', Rule::in(['USER', 'ADMIN'])],
        ]);

        $email = strtolower(trim($validated['email']));
        if (User::where('email', $email)->exists()) {
            return response()->json(['error' => 'A user with this email already exists'], 409);
        }

        $user = new User();
        $user->name = trim($validated['name']);
        $user->email = $email;
        $user->password = Hash::make($validated['password']);
        $user->role = $validated['role'] ?? 'USER';
        $user->save();

        return response()->json([
            'user' => $user->only(['id', 'name', 'email', 'role', 'created_at']),
        ], 201);
    }

    public function updateRole(Request $request, string $id)
    {
        $validated = $request->validate([
            'role' => ['required', Rule::in(['USER', 'ADMIN'])],
        ]);
        return $this->changeUser($request, $id, $validated['role']);
    }

    public function deleteUser(Request $request, string $id)
    {
        return $this->changeUser($request, $id, null);
    }

    private function changeUser(Request $request, string $id, ?string $role)
    {
        return DB::transaction(function () use ($request, $id, $role) {
            if (DB::getDriverName() === 'pgsql') {
                DB::statement('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
            }
            $actorId = $request->user()->getKey();
            if (User::whereKey($actorId)->value('role') !== 'ADMIN') {
                return response()->json(['error' => 'Administrator access is required'], 403);
            }
            $user = User::findOrFail($id);
            if ($user->getKey() === $actorId && $role !== 'ADMIN') {
                return response()->json(['error' => 'Cannot remove your own administrator access'], 400);
            }
            if ($user->role === 'ADMIN' && $role !== 'ADMIN' &&
                User::where('role', 'ADMIN')->count() <= 1) {
                return response()->json(['error' => 'Cannot remove the last administrator'], 409);
            }
            if ($role === null) {
                $user->delete();
                return response()->json(['message' => 'User deleted successfully']);
            }
            $user->role = $role;
            $user->save();
            return response()->json(['user' => $user->only(['id', 'email', 'role'])]);
        }, 3);
    }
}
