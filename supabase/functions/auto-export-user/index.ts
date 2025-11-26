import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Get all users
    const { data: users, error: usersError } = await supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });

    if (usersError) throw usersError;

    // Format data for CSV (simpler approach that works in Deno)
    const headers = ["S.No", "Name", "Phone", "Joined Date", "Joined Time"];
    const rows = (users || []).map((user, index) => [
      index + 1,
      user.full_name || "N/A",
      user.phone || "N/A",
      new Date(user.created_at).toLocaleDateString(),
      new Date(user.created_at).toLocaleTimeString(),
    ]);

    // Create CSV content
    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(","))
    ].join("\n");

    // Convert to Uint8Array
    const encoder = new TextEncoder();
    const csvBuffer = encoder.encode(csvContent);

    // Upload to storage
    const filename = `users_${new Date().toISOString().split('T')[0]}.csv`;
    const { error: uploadError } = await supabase.storage
      .from("excel-exports")
      .upload(filename, csvBuffer, {
        contentType: "text/csv",
        upsert: true,
      });

    if (uploadError) throw uploadError;

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: "Users data file generated successfully",
        filename 
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, "Content-Type": "application/json" } 
      }
    );
  } catch (error: any) {
    console.error("Error generating users Excel:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { ...corsHeaders, "Content-Type": "application/json" } 
      }
    );
  }
});
