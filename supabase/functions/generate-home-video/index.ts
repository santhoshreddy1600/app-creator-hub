import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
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
    const { planId, sqft, bhk, facing, width, length, floors, floorConfigurations, vasthuConfig } = await req.json();

    console.log("Received request for home video generation:", { planId, sqft, bhk, facing, floors });

    // Validate input
    if (!planId || !sqft || !bhk || !facing) {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const VEO3_API_KEY = Deno.env.get("VEO3_API_KEY");
    if (!VEO3_API_KEY) {
      console.error("VEO3_API_KEY not configured");
      return new Response(
        JSON.stringify({ error: "Video generation service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get plan details from database
    const { data: planData, error: planError } = await supabase
      .from("architect_plans")
      .select("*")
      .eq("id", planId)
      .single();

    if (planError || !planData) {
      console.error("Error fetching plan:", planError);
      return new Response(
        JSON.stringify({ error: "Plan not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Build video prompt based on house specifications
    const totalSqft = sqft * floors;
    const facingDirection = facing.charAt(0).toUpperCase() + facing.slice(1);
    
    // Build room description based on BHK and floor configurations
    let roomDescription = `${bhk} bedrooms, living room, kitchen, ${Math.max(1, Math.ceil(bhk / 2))} bathrooms`;
    
    if (floorConfigurations && Array.isArray(floorConfigurations)) {
      const floorDetails = floorConfigurations.map((config: any, index: number) => {
        const floorName = index === 0 ? "ground floor" : `floor ${index + 1}`;
        if (config.purpose === "parking") {
          return `${floorName} with parking`;
        }
        return `${floorName} with ${config.bedrooms || 0} bedrooms`;
      }).join(", ");
      roomDescription += `. Layout: ${floorDetails}`;
    }

    // Vasthu elements
    let vasthuDescription = "";
    if (vasthuConfig && vasthuConfig.enabled) {
      vasthuDescription = ` The house follows Vasthu principles with entrance facing ${vasthuConfig.entrancePosition || facingDirection}.`;
    }

    // Create detailed prompt for home tour video
    const videoPrompt = `Cinematic 4K home tour video walkthrough of a beautiful modern Indian residential house. ${bhk} BHK home, ${totalSqft} square feet total area${floors > 1 ? ` spread across ${floors} floors` : ""}. ${facingDirection} facing property with ${roomDescription}.${vasthuDescription}

The video shows a smooth, professional real estate style walkthrough starting from the main entrance, moving through the living room, showcasing the kitchen, bedrooms with attached bathrooms, and any special features. Modern Indian architecture with clean lines, marble flooring, wooden accents, and contemporary furniture. Natural lighting through large windows, warm ambient lighting in evening shots. Professional camera movement with steady gimbal shots, slow revealing pans, and elegant transitions between rooms. High-end real estate promotional video quality.`;

    console.log("Video generation prompt:", videoPrompt);

    // Call VEO3 API for video generation
    console.log("Starting video generation with VEO3...");
    
    const veoResponse = await fetch("https://api.veo3gen.co/api/veo/text-to-video", {
      method: "POST",
      headers: {
        "X-API-Key": VEO3_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt: videoPrompt,
        model: "veo-3.0-generate-preview",
        durationSeconds: 8,
        aspectRatio: "16:9",
        generateAudio: true,
      }),
    });

    if (!veoResponse.ok) {
      const errorText = await veoResponse.text();
      console.error("VEO3 API error:", veoResponse.status, errorText);
      
      // Update plan with error status
      await supabase
        .from("architect_plans")
        .update({ 
          payment_status: "failed",
          ai_generated_file: JSON.stringify({ error: `Video generation failed: ${errorText}` })
        })
        .eq("id", planId);
      
      return new Response(
        JSON.stringify({ error: `Video generation failed: ${errorText}` }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const veoData = await veoResponse.json();
    console.log("VEO3 initial response:", JSON.stringify(veoData));

    // VEO3 returns a task ID for async generation, we need to poll for completion
    const taskId = veoData.task_id || veoData.id || veoData.requestId;
    
    if (!taskId) {
      // If direct video URL is returned
      if (veoData.video_url || veoData.output) {
        const videoUrl = veoData.video_url || veoData.output;
        
        // Update the plan with video URL
        await supabase
          .from("architect_plans")
          .update({ 
            payment_status: "completed",
            ai_generated_file: JSON.stringify({ 
              videoUrl: videoUrl,
              type: "home_video",
              generatedAt: new Date().toISOString()
            })
          })
          .eq("id", planId);
        
        return new Response(
          JSON.stringify({ success: true, videoUrl }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      console.error("No task ID or video URL in response:", veoData);
      return new Response(
        JSON.stringify({ error: "Invalid response from video service", details: veoData }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Poll for video completion (with timeout)
    const maxAttempts = 60; // 5 minutes max (5 seconds * 60)
    let attempts = 0;
    let videoUrl = null;

    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
      attempts++;

      console.log(`Polling video status (attempt ${attempts}/${maxAttempts})...`);

      const statusResponse = await fetch(`https://api.veo3gen.co/api/veo/status/${taskId}`, {
        headers: {
          "X-API-Key": VEO3_API_KEY,
        },
      });

      if (!statusResponse.ok) {
        console.error("Status check failed:", statusResponse.status);
        continue;
      }

      const statusData = await statusResponse.json();
      console.log("Status response:", JSON.stringify(statusData));

      if (statusData.status === "completed" || statusData.status === "success") {
        videoUrl = statusData.video_url || statusData.output || statusData.result?.video_url;
        break;
      } else if (statusData.status === "failed" || statusData.status === "error") {
        console.error("Video generation failed:", statusData);
        
        await supabase
          .from("architect_plans")
          .update({ 
            payment_status: "failed",
            ai_generated_file: JSON.stringify({ error: statusData.error || "Video generation failed" })
          })
          .eq("id", planId);
        
        return new Response(
          JSON.stringify({ error: statusData.error || "Video generation failed" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      // Continue polling for pending/processing status
    }

    if (!videoUrl) {
      console.error("Video generation timed out");
      
      await supabase
        .from("architect_plans")
        .update({ 
          payment_status: "timeout",
          ai_generated_file: JSON.stringify({ error: "Video generation timed out", taskId })
        })
        .eq("id", planId);
      
      return new Response(
        JSON.stringify({ error: "Video generation timed out. Please try again.", taskId }),
        { status: 504, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update the plan with video URL
    await supabase
      .from("architect_plans")
      .update({ 
        payment_status: "completed",
        ai_generated_file: JSON.stringify({ 
          videoUrl: videoUrl,
          type: "home_video",
          taskId: taskId,
          generatedAt: new Date().toISOString()
        })
      })
      .eq("id", planId);

    console.log("Video generation completed successfully:", videoUrl);

    return new Response(
      JSON.stringify({ success: true, videoUrl }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: unknown) {
    console.error("Error in generate-home-video:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
