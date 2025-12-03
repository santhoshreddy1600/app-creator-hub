import { serve } from "https://deno.land/std@0.170.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { planId, sqft, bhk, facing, width, length, floors } = await req.json();
    
    // Validate inputs
    if (!planId || typeof planId !== 'string') {
      return new Response(
        JSON.stringify({ error: "Invalid plan ID", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!sqft || typeof sqft !== 'number' || sqft < 100 || sqft > 10000) {
      return new Response(
        JSON.stringify({ error: "Square feet must be between 100 and 10,000", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!bhk || typeof bhk !== 'number' || bhk < 1 || bhk > 10) {
      return new Response(
        JSON.stringify({ error: "BHK must be between 1 and 10", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const validFacings = ['north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest'];
    if (!facing || !validFacings.includes(facing.toLowerCase())) {
      return new Response(
        JSON.stringify({ error: "Invalid facing direction", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!floors || typeof floors !== 'number' || floors < 1 || floors > 5) {
      return new Response(
        JSON.stringify({ error: "Floors must be between 1 and 5", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Lovable API key not configured", success: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Calculate area per floor
    const areaPerFloor = Math.round(sqft / floors);
    
    // Define floor names
    const floorNames = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];
    
    // Calculate bedroom distribution across all floors
    const calculateBedroomDistribution = (totalBhk: number, totalFloors: number) => {
      const distribution: number[] = [];
      
      if (totalFloors === 1) {
        distribution.push(totalBhk);
        return distribution;
      }
      
      const groundFloorBedrooms = totalBhk >= 4 ? 1 : 0;
      distribution.push(groundFloorBedrooms);
      
      const remainingBedrooms = totalBhk - groundFloorBedrooms;
      const upperFloors = totalFloors - 1;
      const basePerFloor = Math.floor(remainingBedrooms / upperFloors);
      const extraBedrooms = remainingBedrooms % upperFloors;
      
      for (let i = 0; i < upperFloors; i++) {
        const bedroomsForFloor = basePerFloor + (i < extraBedrooms ? 1 : 0);
        distribution.push(Math.max(1, bedroomsForFloor));
      }
      
      return distribution;
    };
    
    const bedroomDistribution = calculateBedroomDistribution(bhk, floors);
    console.log(`BHK Distribution across ${floors} floors:`, bedroomDistribution);

    const getRoomDistribution = (totalBhk: number, totalFloors: number, floorIndex: number) => {
      const bedroomsForThisFloor = bedroomDistribution[floorIndex];
      
      if (totalFloors === 1) {
        return {
          bedrooms: totalBhk,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: false,
          hasStairsDown: false,
          bathrooms: Math.ceil(totalBhk / 2) + 1
        };
      }
      
      if (floorIndex === 0) {
        return {
          bedrooms: bedroomsForThisFloor,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: true,
          hasStairsDown: false,
          bathrooms: bedroomsForThisFloor > 0 ? 2 : 1
        };
      }
      
      return {
        bedrooms: bedroomsForThisFloor,
        hasKitchen: false,
        hasLivingRoom: floorIndex === 1,
        hasDiningArea: false,
        hasStairsUp: floorIndex < totalFloors - 1,
        hasStairsDown: true,
        bathrooms: Math.max(1, Math.ceil(bedroomsForThisFloor / 2))
      };
    };

    const generateFloorPrompt = (floorIndex: number, totalFloors: number) => {
      const floorName = floorNames[floorIndex];
      const distribution = getRoomDistribution(bhk, totalFloors, floorIndex);
      
      const plotWidth = width || Math.round(Math.sqrt(sqft * 1.2));
      const plotLength = length || Math.round(sqft / plotWidth);
      
      // Calculate realistic room dimensions
      const livingW = Math.round(plotWidth * 0.35);
      const livingL = Math.round(plotLength * 0.35);
      const kitchenW = Math.round(plotWidth * 0.25);
      const kitchenL = Math.round(plotLength * 0.25);
      const diningW = Math.round(plotWidth * 0.25);
      const diningL = Math.round(plotLength * 0.3);
      const masterW = Math.round(plotWidth * 0.35);
      const masterL = Math.round(plotLength * 0.35);
      const bedroomW = Math.round(plotWidth * 0.25);
      const bedroomL = Math.round(plotLength * 0.28);
      const bathW = 10;
      const bathL = 5;
      const balconyW = 14;
      const balconyL = 8;
      
      let roomsList = "";
      let bedroomCount = 0;
      
      if (distribution.hasLivingRoom) {
        roomsList += `LIVING BEDROOM ${++bedroomCount} (${livingW}x${livingL}), `;
      }
      
      if (distribution.hasKitchen) {
        roomsList += `KITCHEN (${kitchenW}x${kitchenL}), DINING (${diningW}x${diningL}), `;
      }
      
      for (let b = 0; b < distribution.bedrooms; b++) {
        if (b === 0 && (floorIndex > 0 || totalFloors === 1)) {
          roomsList += `MASTER BEDROOM ${++bedroomCount} (${masterW}x${masterL}), `;
        } else {
          roomsList += `BEDROOM ${++bedroomCount} (${bedroomW}x${bedroomL}), `;
        }
      }
      
      for (let bath = 0; bath < distribution.bathrooms; bath++) {
        roomsList += `BATHROOM (${bathW}x${bathL}), `;
      }
      
      // Add balconies
      const balconyCount = Math.min(4, distribution.bedrooms + 1);
      for (let bal = 0; bal < balconyCount; bal++) {
        roomsList += `BALCONI${bal > 0 ? 'E' : 'ES'} (${balconyW}x${balconyL}), `;
      }

      return `Generate a professional 2D architectural floor plan image exactly like an architect's technical drawing.

STYLE: Clean black and white architectural floor plan with thick black walls, clear room labels with dimensions in parentheses, furniture layouts, and a compass rose.

SPECIFICATIONS:
- ${bhk} BHK ${floorName === 'Ground Floor' ? 'SINGLE' : floorName.toUpperCase()} FLOOR PLAN
- TOTAL AREA: ${sqft} SQ FT
- SCALE: 1/8" = 1'-0
- ${facing.toUpperCase()} FACING

ROOMS TO INCLUDE (each with dimension label like "ROOM NAME (WIDTHxLENGTH)"):
${roomsList}

REQUIRED ELEMENTS:
1. Black thick walls forming room boundaries
2. Each room labeled with name and dimensions in format "ROOM NAME (WxL)" inside the room
3. Door openings with swing arcs
4. Window symbols on exterior walls
5. Furniture: beds in bedrooms, sofa/chairs in living, dining table, kitchen counter/stove
6. Compass rose in bottom right showing N, S, E, W directions
7. Title block at bottom: "${floorName.toUpperCase()} PLAN" with "TOTAL AREA: ${sqft} SQ FT" and "SCALE: 1/8" = 1'-0"
8. Dashed line border around the entire plan
9. Small circles with + symbols at exterior corners
${distribution.hasStairsUp ? '10. Staircase going UP marked clearly' : ''}
${distribution.hasStairsDown ? '10. Staircase going DOWN marked clearly' : ''}
${floorIndex === 0 ? `11. Main entrance on ${facing.toUpperCase()} side` : ''}

OUTPUT: A clean, professional black and white architectural floor plan that looks exactly like a hand-drafted technical drawing from an architect's office.`;
    };

    console.log(`Generating ${floors} floor plans with Lovable AI (Gemini)...`);

    const floorPlanImages: string[] = [];
    
    for (let i = 0; i < floors; i++) {
      const floorPrompt = generateFloorPrompt(i, floors);
      console.log(`Generating ${floorNames[i]} plan...`);
      console.log(`Prompt: ${floorPrompt.substring(0, 200)}...`);

      const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash-image-preview",
          messages: [
            {
              role: "user",
              content: floorPrompt
            }
          ],
          modalities: ["image", "text"]
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Lovable AI error for ${floorNames[i]}:`, response.status, errorText);
        
        if (response.status === 429) {
          return new Response(
            JSON.stringify({ 
              error: "AI service rate limited. Please try again in a few minutes.", 
              success: false 
            }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        
        if (response.status === 402) {
          return new Response(
            JSON.stringify({ 
              error: "AI credits exhausted. Please contact support.", 
              success: false 
            }),
            { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        
        return new Response(
          JSON.stringify({ 
            error: `Failed to generate ${floorNames[i]} plan. Please try again.`, 
            success: false 
          }),
          { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const data = await response.json();
      console.log(`Lovable AI response for ${floorNames[i]}:`, JSON.stringify(data).substring(0, 500));

      // Extract image from the response
      const imageData = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      
      if (!imageData) {
        console.error(`No image in response for ${floorNames[i]}:`, data);
        return new Response(
          JSON.stringify({ 
            error: `Failed to get image for ${floorNames[i]}. The AI did not return an image.`, 
            success: false 
          }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      floorPlanImages.push(imageData);
      console.log(`${floorNames[i]} generated successfully`);
      
      // Add a small delay between requests to avoid rate limiting
      if (i < floors - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    console.log(`All ${floors} floor plans generated successfully`);

    const { error: updateError } = await supabaseClient
      .from("architect_plans")
      .update({
        ai_generated_file: JSON.stringify({
          floorPlans: floorPlanImages,
          floors: floors,
          floorNames: floorNames.slice(0, floors)
        }),
        payment_status: "completed"
      })
      .eq("id", planId);

    if (updateError) {
      console.error("Database update error:", updateError);
      throw updateError;
    }

    console.log("Plan updated successfully with all floor images");

    return new Response(
      JSON.stringify({ 
        success: true,
        floorPlans: floorPlanImages,
        floors: floors
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: any) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ 
        error: error.message || "An unexpected error occurred", 
        success: false 
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
