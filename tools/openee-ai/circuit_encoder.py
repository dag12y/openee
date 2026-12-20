"""Trainable encoder and two heads. Quantities always bypass the network."""
import torch
from torch import nn
from transformers import BertModel


class CircuitEncoder(nn.Module):
    def __init__(self, encoder, intents, rows):
        super().__init__()
        self.encoder = encoder
        size = encoder.config.hidden_size
        self.head = nn.Sequential(nn.LayerNorm(size * 2), nn.Dropout(.1),
                                  nn.Linear(size * 2, intents + rows))

    def forward(self, input_ids, attention_mask):
        x = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        mask = attention_mask.unsqueeze(-1).float()
        mean = (x * mask).sum(1) / mask.sum(1).clamp_min(1)
        return self.head(torch.cat((x[:, 0], mean), 1))
